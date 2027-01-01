// ビルドした Worker を手元の workerd で動かし、Cloudflare が残す記録(出力・投げたもの・終わり方)を読む。
// ふつうの手元のサーバは、記録に残らないもの(エラーの cause 等)まで端末に出すため、違いが見えない。
// 記録は、Cloudflare がほかの Worker に渡すのと同じ形(tail Worker の events)で受け取る。使い方は ../trying-out.md
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

// prepare.ts がビルドした Worker と、手元のデータ
const BUILT = ".cloudflare/output/v1/workers/default";
const STATE = ".cloudflare/state/v3";
// Worker に渡す、作り物の秘密の値。監査の道具が手元のサーバに渡すものと同じ
const PASSPHRASE = "local";
const API_TOKEN = "local";
// 記録が届くまで待つ長さと、見に行く間隔(ミリ秒)。届くまでは0.1秒もかからず、PC が忙しくても足りるように選んだ
const ARRIVED_WITHIN_MS = 5000;
const POLL_MS = 50;

// 記録の項目は https://developers.cloudflare.com/workers/runtime-apis/handlers/tail/
type Recorded = {
  outcome: string;
  logs: { level: string; message: unknown[] }[];
  exceptions: { name: string; message: string; stack?: string }[];
  event: {
    request?: { method: string; url: string };
    response?: { status: number };
    cron?: string;
  };
};

// 使う所だけの、miniflare の形
type Worker = {
  fetch(url: string, init?: RequestInit): Promise<Response>;
  scheduled(options: { scheduledTime: Date; cron: string }): Promise<{ outcome: string }>;
};
type Miniflare = { getWorker(name: string): Promise<Worker>; dispose(): Promise<void> };
type MiniflareModule = {
  Miniflare: new (options: unknown) => Miniflare;
  convertV4MiniflareOptions(options: unknown): object;
};

// 届いた記録を持っておき、尋ねられたら渡す Worker
const TAIL = `const kept = [];
export default {
  tail(events) { kept.push(...JSON.parse(JSON.stringify(events))); },
  fetch() { return Response.json(kept); },
};`;

// 手元のサーバ(vite preview)が使うものと同じ版になるように、package.json には足さず、そのプラグインのものを使う
const loadMiniflare = (): MiniflareModule =>
  createRequire(import.meta.resolve("@cloudflare/vite-plugin"))("miniflare");

// 判断に使うものだけにする(残りは、作り物の接続元の情報と、手元では測れない時間)
function essentials({ outcome, logs, exceptions, event }: Recorded): Recorded {
  const { request, response, cron } = event;
  return {
    outcome,
    logs: logs.map(({ level, message }) => ({ level, message })),
    exceptions: exceptions.map(({ name, message, stack }) => ({ name, message, stack })),
    event: request ? { request: { method: request.method, url: request.url }, response } : { cron },
  };
}

// folder は、ビルドしたもののあるフォルダ。サーバを止めてから呼ぶ(同じデータを使うため)
export async function startRecorded(folder = ".") {
  const built = resolve(folder, BUILT);
  const { compatibilityDate, env, triggers, manifest } = JSON.parse(
    readFileSync(resolve(built, "worker.config.json"), "utf8"),
  );
  const { Miniflare, convertV4MiniflareOptions } = loadMiniflare();
  const miniflare = new Miniflare({
    ...convertV4MiniflareOptions({
      cf: false,
      workers: [
        {
          name: "meep",
          modules: true,
          rootPath: resolve(built, "bundle"),
          scriptPath: manifest.mainModule,
          compatibilityDate,
          bindings: { PASSPHRASE, API_TOKEN },
          d1Databases: { DB: env.DB.id },
          r2Buckets: { IMAGES: env.IMAGES.name },
          tails: ["tail"],
        },
        { name: "tail", modules: true, script: TAIL, compatibilityDate },
      ],
    }),
    // 上のものは、これを空で持っているため、後に書く
    resourcePersistencePath: resolve(folder, STATE),
  });
  const worker = await miniflare.getWorker("meep");
  const tail = await miniflare.getWorker("tail");
  let asked = 0;

  return {
    // 外部用の API には、手元の鍵を付ける
    fetch(path: string, init: RequestInit = {}): Promise<Response> {
      asked++;
      const headers = new Headers(init.headers);
      if (!headers.has("authorization")) headers.set("authorization", `Bearer ${API_TOKEN}`);
      return worker.fetch(`https://meep.test${path}`, { ...init, headers: [...headers] });
    },
    // 毎日の定期処理。time は、動くはずだった時刻(ミリ秒)
    runDailyJobs(time = Date.now()): Promise<{ outcome: string }> {
      asked++;
      return worker.scheduled({ scheduledTime: new Date(time), cron: triggers[0].schedule });
    },
    // 頼んだ数の記録が届くのを待って、全部を返す
    async records(): Promise<Recorded[]> {
      const deadline = Date.now() + ARRIVED_WITHIN_MS;
      for (;;) {
        const kept = (await (await tail.fetch("https://tail.test/")).json()) as Recorded[];
        if (kept.length >= asked) return kept.map(essentials);
        if (Date.now() > deadline)
          throw new Error(`Only ${kept.length} of ${asked} records arrived`);
        await new Promise((next) => setTimeout(next, POLL_MS));
      }
    },
    stop: () => miniflare.dispose(),
  };
}
