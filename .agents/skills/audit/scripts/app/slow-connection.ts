// 動いているサーバの前に、遅く、途中で切れる通信をはさむ。ブラウザの、通信を遅くする設定は、Service Worker が読むものに
// 届かないため、別のポートで受けて取り次ぐ。使い方は ../../running-the-app.md
import { once } from "node:events";
import { createServer, request, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { PassThrough } from "node:stream";
import { buffer } from "node:stream/consumers";
import { pipeline } from "node:stream/promises";
import { setImmediate, setTimeout } from "node:timers/promises";
import { createGzip } from "node:zlib";
import type { Server } from "./app.ts";

// Lighthouse の、遅い 4G の速さ
// https://github.com/GoogleChrome/lighthouse/blob/main/docs/throttling.md
const SLOW_4G_MBITS = 1.6;
// この時間に送れる分ずつに分けて送る(ミリ秒)。短いと、タイマーの遅れ(1ミリ秒ほど)が積もって、頼んだ速さより遅くなる
const PIECE_MS = 50;
// Cloudflare が縮めて送る種類のうち、アプリが使うもの(画像は、もう縮んでいるため、そのまま送る)
// https://developers.cloudflare.com/speed/optimization/content/compression/
const COMPRESSED = /^(text\/|application\/(json|javascript|manifest\+json|wasm)|image\/svg)/;

export type SlowConnection = Server & {
  // 今から bytes だけ(縮めた後の大きさ。どの応答も合わせて)届いた所で、つながりを全て1回切り、切れたら返る。その後は、またつながる
  cutAfter: (bytes: number) => Promise<void>;
};

// 1本の線。through に通すものは、どれも合わせて mbits(Mbit/s)の速さで進む。cutAfter で頼んだ分が通ると、breakAll を呼ぶ
function slowLine(mbits: number, breakAll: () => void) {
  const bytesPerMs = (mbits * 1_000_000) / 8 / 1000;
  const pieceBytes = Math.ceil(bytesPerMs * PIECE_MS);
  let freeAt = 0; // 線が空く時刻
  let cut: { left: number; done: () => void } | undefined;

  // 次に送る大きさと、それが切る所までの最後なら、切れたことを伝える関数
  function nextPiece(rest: number): { bytes: number; done?: () => void } {
    const bytes = Math.min(rest, pieceBytes);
    if (!cut) return { bytes };
    if (cut.left > bytes) {
      cut.left -= bytes;
      return { bytes };
    }
    const { left, done } = cut;
    cut = undefined;
    return { bytes: left, done };
  }

  async function* through(answer: AsyncIterable<Buffer>) {
    for await (const chunk of answer) {
      for (let at = 0; at < chunk.length;) {
        const { bytes, done } = nextPiece(chunk.length - at);
        freeAt = Math.max(freeAt, performance.now()) + bytes / bytesPerMs;
        await setTimeout(Math.max(0, freeAt - performance.now()));
        yield chunk.subarray(at, (at += bytes));
        if (!done) continue;
        await setImmediate(); // 渡したものは、すぐには送られない。先に切ると、届かない
        breakAll();
        done();
      }
    }
  }

  const cutAfter = (bytes: number) => new Promise<void>((done) => (cut = { left: bytes, done }));
  return { through, cutAfter };
}

// to(サーバの URL)への通信を取り次ぐ。端末では、返す url を開く。応答は gzip で縮め、mbits(Mbit/s)の1本の線を分け合って届ける。
// 送る方は遅くしない
export async function connectSlowly(to: string, mbits = SLOW_4G_MBITS): Promise<SlowConnection> {
  const line = slowLine(mbits, () => server.closeAllConnections());

  async function pass(asked: IncomingMessage, answer: ServerResponse): Promise<void> {
    // 全部受け取ってから、まとめて送る。届くそばから送ると、中身を読まずに断って閉じるサーバでは、閉じた後に書いて失敗し、
    // もう届いている答えまで失う
    const body = await buffer(asked);
    const passed = request(new URL(asked.url!, to), {
      method: asked.method,
      headers: { ...asked.headers, "accept-encoding": "identity" },
    });
    const responded = once(passed, "response") as Promise<[IncomingMessage]>;
    passed.on("error", () => {}); // 答えの後に、残りを送れなくなってもよい。答えの前なら、responded が投げる
    passed.end(body);
    const [got] = await responded;
    // 縮めると変わる長さは、伝えない
    const { "content-length": _, ...headers } = got.headers;
    const compresses = COMPRESSED.test(headers["content-type"] ?? "");
    answer.writeHead(got.statusCode!, {
      ...headers,
      ...(compresses && { "content-encoding": "gzip" }),
    });
    await pipeline(got, compresses ? createGzip() : new PassThrough(), line.through, answer);
  }

  // 途中で切れたか、サーバが応えなければ、端末にも、切れた通信として見せる
  const server = createServer(
    (asked, answer) => void pass(asked, answer).catch(() => answer.destroy()),
  );
  server.listen(0, "localhost");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://localhost:${port}`,
    cutAfter: line.cutAfter,
    stop: async () => {
      server.close();
      server.closeAllConnections();
      await once(server, "close");
    },
  };
}
