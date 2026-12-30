import { randomBytes } from "node:crypto";
import { createServer, get } from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout } from "node:timers/promises";
import { afterEach, beforeEach, expect, it, onTestFinished } from "vitest";
import { connectSlowly, type SlowConnection } from "./slow-connection.ts";
import { startSmallServer } from "../test/small-page.ts";

// 速さを見ないテストで、待たされないだけの速さ(Mbit/s)
const FAST = 1000;
// 速さを見るテストで使う速さ(Mbit/s)と、1ミリ秒に届く大きさ
const SLOW = 1;
const SLOW_BYTES_PER_MS = 125;

let server: Awaited<ReturnType<typeof startSmallServer>>;
const connections: SlowConnection[] = [];
beforeEach(async () => {
  server = await startSmallServer();
});
afterEach(async () => {
  for (const connection of connections.splice(0)) await connection.stop();
  server.close();
});

async function connect(mbits?: number, to = server.url): Promise<SlowConnection> {
  const connection = await connectSlowly(to, mbits);
  connections.push(connection);
  return connection;
}

// 縮まない中身を、サーバが返すようにする
function answerWithBytes(bytes: number): Buffer {
  const body = randomBytes(bytes);
  Object.assign(server.answer, { body, headers: { "content-type": "image/webp" } });
  return body;
}

// 切れるまでに届いた大きさ(バイト)
const receivedBeforeCut = (url: string) =>
  new Promise<number>((resolve, reject) => {
    get(url, (response) => {
      let received = 0;
      response.on("data", ({ length }: Buffer) => (received += length));
      response.on("end", () => reject(new Error("The answer was not cut")));
      response.on("error", () => resolve(received));
    }).on("error", reject);
  });

it("頼んだことも、サーバの応答も、そのまま取り次ぐ", async () => {
  const { url } = await connect(FAST);
  const headers = { "content-type": "application/json", "set-cookie": "a=1" };
  Object.assign(server.answer, { status: 201, body: '{"saved":true}', headers });
  const answer = await fetch(`${url}/memos/1?since=0`, {
    method: "PATCH",
    headers: { "x-meep-build": "a" },
    body: "牛乳",
  });
  // サーバには縮めさせず、縮めるのを1回にする
  const received = { "x-meep-build": "a", "accept-encoding": "identity" };
  expect(server.received).toMatchObject([
    { method: "PATCH", url: "/memos/1?since=0", body: "牛乳", headers: received },
  ]);
  expect(answer.status).toBe(201);
  expect(answer.headers.getSetCookie()).toEqual(["a=1"]);
  expect(await answer.json()).toEqual({ saved: true });
});

it("サーバが、送ったものを読まずに断って閉じても、その答えを届ける", async () => {
  const refusing = createServer((_, answer) =>
    answer.writeHead(413, { connection: "close" }).end("too large"),
  );
  await new Promise<void>((resolve) => refusing.listen(0, "localhost", resolve));
  onTestFinished(() => void refusing.close());
  const { port } = refusing.address() as AddressInfo;
  const { url } = await connect(FAST, `http://localhost:${port}`);
  const answer = await fetch(url, { method: "PUT", body: new Uint8Array(5_000_000) });
  expect(answer.status).toBe(413);
  expect(await answer.text()).toBe("too large");
});

it.each([
  ["application/json; charset=utf-8", "gzip"],
  ["text/javascript", "gzip"],
  ["application/manifest+json", "gzip"],
  ["application/wasm", "gzip"],
  ["image/svg+xml", "gzip"],
  ["image/webp", null],
])("%s は、縮め方を %s にして届ける", async (type, encoding) => {
  const { url } = await connect(FAST);
  const body = "牛乳を買う。".repeat(1000);
  const headers = { "content-type": type, "content-length": Buffer.byteLength(body) };
  Object.assign(server.answer, { body, headers });
  const answer = await fetch(url + "/memos");
  expect(answer.headers.get("content-encoding")).toBe(encoding);
  expect(await answer.text()).toBe(body);
});

async function timeToReceive(paths: string[], mbits?: number): Promise<number> {
  const { url } = await connect(mbits);
  const start = performance.now();
  await Promise.all(paths.map(async (path) => (await fetch(url + path)).arrayBuffer()));
  return performance.now() - start;
}

it("2つの応答が、1本の線の速さを分け合う", async () => {
  answerWithBytes(20_000);
  // タイマーは、1ミリ秒未満だけ早く終わることがある
  expect(await timeToReceive(["/memos", "/images"], SLOW)).toBeGreaterThan(
    (2 * 20_000) / SLOW_BYTES_PER_MS - 1,
  );
});

it("空いていた時間の分を、次の応答で取り戻さない", async () => {
  answerWithBytes(20_000);
  const { url } = await connect(SLOW);
  const receive = async () => (await fetch(url + "/memos")).arrayBuffer();
  await receive();
  await setTimeout(100);
  const start = performance.now();
  await receive();
  expect(performance.now() - start).toBeGreaterThan(20_000 / SLOW_BYTES_PER_MS - 1);
});

it("速さを決めなければ、1.6 Mbit/s で届ける", async () => {
  answerWithBytes(100_000);
  const time = await timeToReceive(["/memos"]);
  expect(time).toBeGreaterThan(500 - 1);
  expect(time).toBeLessThan(650); // 1.2 Mbit/s なら 667 ミリ秒かかる
});

it("縮めた応答は、縮めた後の大きさの分しか、かからない", async () => {
  const body = "a".repeat(1_000_000); // 1000分の1ほどに縮む。縮めなければ8秒かかる
  Object.assign(server.answer, { body, headers: { "content-type": "text/plain" } });
  expect(await timeToReceive(["/memos"], SLOW)).toBeLessThan(body.length / SLOW_BYTES_PER_MS / 2);
});

it("決めた大きさが届いた所で、どの応答も1回だけ切り、その後はまたつながる", async () => {
  const connection = await connect(SLOW);
  const body = answerWithBytes(100_000);
  const cut = connection.cutAfter(50_000);
  const received = await Promise.all([
    receivedBeforeCut(connection.url + "/memos"),
    receivedBeforeCut(connection.url + "/images"),
  ]);
  await cut;
  const total = received[0] + received[1];
  expect(total).toBe(50_000);
  const again = await fetch(connection.url + "/memos");
  expect(Buffer.from(await again.arrayBuffer()).equals(body)).toBe(true);
});

it.each([
  ["途中", 20],
  ["終わり", 100],
])("小さな応答も、頼んだ通りに切れる(%s)", async (_, bytes) => {
  const connection = await connect(SLOW);
  answerWithBytes(100);
  void connection.cutAfter(bytes);
  expect(await receivedBeforeCut(connection.url + "/memos")).toBe(bytes);
});

it("いくつもの応答に分かれていても、合わせた大きさで切る", async () => {
  const connection = await connect(FAST);
  answerWithBytes(20_000);
  let isCut = false;
  void connection.cutAfter(50_000).then(() => (isCut = true));
  const receive = async () => (await fetch(connection.url + "/memos")).arrayBuffer();
  await receive();
  await receive();
  expect(isCut).toBe(false);
  await expect(receive()).rejects.toThrow();
  expect(isCut).toBe(true);
});

it("止めると、届いている途中の応答を待たずに切る", async () => {
  const connection = await connectSlowly(server.url, SLOW);
  answerWithBytes(100_000);
  const answer = await fetch(connection.url + "/memos");
  const received = expect(answer.arrayBuffer()).rejects.toThrow();
  await connection.stop();
  await received;
});

it("サーバが止まっていれば、通信の失敗として見せる", async () => {
  const { url } = await connect(FAST);
  server.close();
  await expect(fetch(url + "/memos")).rejects.toThrow("fetch failed");
});
