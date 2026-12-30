// 手元で動いている Worker の CPU の時間を、開発者ツールのプロファイラで測る。Worker の中の時計は、処理の間は進まず、
// 外から測ると、D1 とサーバの道具の時間まで入るため
// (https://developers.cloudflare.com/workers/observability/dev-tools/cpu-usage/ のやり方を、スクリプトから行う)

// 動いている間は、およそ2ミリ秒おきに、どの関数の中にいるかが見える(細かく頼んでも変わらなかった。2026-12-25)。
// 見えた所の間がこれより空いていれば、その間は D1 等を待っていて、Worker は動いていない
const STEP_MS = 2;
// 処理をしていない間の印。ほかの (program) 等は、エンジンが使った時間のため数える
const IDLE = "(idle)";

type Profile = {
  nodes: { id: number; callFrame: { functionName: string } }[];
  samples: number[];
  timeDeltas: number[];
};

// 処理をしていた時間(ミリ秒)と、関数の名前ごとの分け前
export type CpuTime = { ms: number; functions: Map<string, number> };

// longestStep は、見えた所の間のうち、動いていたと見なす長さの上限(ミリ秒)。画面では、待つ間は (idle) と分かり、
// 間はもっと空くため、Infinity にする
export function cpuTimeOf({ nodes, samples, timeDeltas }: Profile, longestStep = STEP_MS): CpuTime {
  const names = new Map(nodes.map(({ id, callFrame }) => [id, callFrame.functionName]));
  const functions = new Map<string, number>();
  let ms = 0;
  samples.forEach((id, i) => {
    const name = names.get(id) || "(anonymous)";
    if (name === IDLE) return;
    // 時刻が前に戻って見えることがある
    const time = Math.min(longestStep, Math.max(0, timeDeltas[i] / 1000));
    ms += time;
    functions.set(name, (functions.get(name) ?? 0) + time);
  });
  return { ms, functions };
}

// プロファイラの口。ポートは起動のたびに変わるため(vite.config.ts の inspectorPort)、サーバの、デバッガへ移るページから読む
async function profilerAddress(serverUrl: string): Promise<string> {
  const page = await fetch(`${serverUrl}/__debug`).then((response) => response.text());
  const address = /[?&]ws=([^&"]+)/.exec(page)?.[1];
  // 道のりが違えば、画面の index.html が返る
  if (!address) throw new Error("Found no profiler of the Worker");
  return `ws://${decodeURIComponent(address)}`;
}

// 動いているサーバの Worker のプロファイラにつなぐ
export async function connectProfiler(serverUrl: string) {
  const url = await profilerAddress(serverUrl);
  // 手元の画面からの求めと分からなければ、すぐ閉じられる
  const headers = { origin: "http://localhost" };
  // 2つ目の引数の headers は Node.js だけのもので、ブラウザの型にはない
  const socket = new WebSocket(url, { headers } as unknown as string[]);
  const waiting = new Map<number, PromiseWithResolvers<unknown>>();
  socket.addEventListener("message", ({ data }) => {
    const { id, result, error } = JSON.parse(String(data));
    if (error) waiting.get(id)?.reject(new Error(error.message));
    else waiting.get(id)?.resolve(result);
  });
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve);
    socket.addEventListener("error", () => reject(new Error(`No answer from ${url}`)));
  });
  socket.addEventListener("close", () => {
    for (const { reject } of waiting.values()) reject(new Error("The profiler closed"));
  });

  let last = 0;
  function send(method: string, params = {}): Promise<unknown> {
    const answer = Promise.withResolvers<unknown>();
    waiting.set(++last, answer);
    socket.send(JSON.stringify({ id: last, method, params }));
    return answer.promise;
  }
  await send("Profiler.enable");
  return {
    async cpuTime(run: () => Promise<unknown>): Promise<CpuTime> {
      await send("Profiler.start");
      await run();
      const { profile } = (await send("Profiler.stop")) as { profile: Profile };
      return cpuTimeOf(profile);
    },
    close: () => socket.close(),
  };
}
