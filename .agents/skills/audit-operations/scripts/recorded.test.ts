import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { openD1 } from "../../audit/scripts/app/local-d1.ts";
import { startRecorded } from "./recorded.ts";

// ビルドした Worker の代わり。リクエストでは、cause のあるエラーを出力に残し、応えた後も少し動き続ける(記録は、終わってから届く)
const WORKER = `export default {
  async fetch(request, env, context) {
    context.waitUntil(new Promise((resolve) => setTimeout(resolve, 300)));
    console.error(new Error("外", { cause: new Error("中") }));
    await env.DB.exec("CREATE TABLE IF NOT EXISTS made (id)");
    await env.IMAGES.put("a", "画像");
    const images = await (await env.IMAGES.get("a")).text();
    const secrets = [env.PASSPHRASE, env.API_TOKEN];
    return Response.json([request.method, request.headers.get("authorization"), images, ...secrets]);
  },
  async scheduled({ scheduledTime, cron }) {
    throw new AggregateError([new Error("中")], scheduledTime + " " + cron);
  },
};`;

let folder: string;
let recorded: Awaited<ReturnType<typeof startRecorded>>;
// 設定に database という ID の D1 を書いて、動かす
async function start(database: string): Promise<void> {
  const built = join(folder, ".cloudflare/output/v1/workers/default");
  mkdirSync(join(built, "bundle"), { recursive: true });
  writeFileSync(join(built, "bundle/index.js"), WORKER);
  const config = {
    compatibilityDate: "2026-12-04",
    env: { DB: { type: "d1", id: database }, IMAGES: { type: "r2", name: "x-images" } },
    triggers: [{ type: "scheduled", schedule: "0 19 * * *" }],
    manifest: { mainModule: "index.js" },
  };
  writeFileSync(join(built, "worker.config.json"), JSON.stringify(config));
  recorded = await startRecorded(folder);
}
beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), "recorded-test-"));
  await start("x");
});
afterEach(async () => {
  await recorded?.stop();
  rmSync(folder, { recursive: true });
});

it("Worker を、手元の鍵・D1・R2 とつないで動かし、残る記録を、遅れて届くものも待って返す", async () => {
  const answer = await recorded.fetch("/api/v1/bug", { method: "POST" });
  expect(await answer.json()).toEqual(["POST", "Bearer local", "画像", "local", "local"]);
  const wrong = { headers: { authorization: "Bearer wrong" } };
  expect((await (await recorded.fetch("/", wrong)).json())[1]).toBe("Bearer wrong");
  expect(await recorded.runDailyJobs(5)).toMatchObject({ outcome: "exception" });

  const d1 = openD1(join(folder, ".cloudflare/state"));
  expect(d1.prepare("SELECT * FROM made").all()).toEqual([]);
  d1.close();
  expect(existsSync(join(folder, ".cloudflare/state/v3/r2/x-images"))).toBe(true);

  const records = await recorded.records();
  expect(records).toHaveLength(3);
  const request = records.find(({ event }) => event.request?.method === "POST");
  const jobs = records.find(({ event }) => event.cron);
  expect(request).toEqual({
    outcome: "ok",
    // cause は、記録に残らない
    logs: [{ level: "error", message: ["Error: 外"] }],
    exceptions: [],
    event: {
      request: { method: "POST", url: "https://meep.test/api/v1/bug" },
      response: { status: 200 },
    },
  });
  expect(jobs).toMatchObject({
    outcome: "exception",
    logs: [],
    exceptions: [
      {
        name: "AggregateError",
        message: "5 0 19 * * *",
        stack: expect.stringContaining("scheduled"),
      },
    ],
    event: { cron: "0 19 * * *" },
  });
});

it("D1 は、設定に書かれた ID のものを使う", async () => {
  await recorded.fetch("/");
  await recorded.stop();
  await start("y");
  await recorded.fetch("/");
  // 1つの D1 を使い続けていれば、投げない
  expect(() => openD1(join(folder, ".cloudflare/state"))).toThrow(/: 2$/);
});

it("時刻を渡さなければ、定期処理は、今の時刻で動く", async () => {
  const before = Date.now();
  await recorded.runDailyJobs();
  const [jobs] = await recorded.records();
  expect(parseInt(jobs!.exceptions[0]!.message, 10)).toBeGreaterThanOrEqual(before);
});
