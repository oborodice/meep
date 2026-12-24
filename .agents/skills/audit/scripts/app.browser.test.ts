import { spawn } from "node:child_process";
import { afterAll, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { MINUTE_MS } from "#shared/time";
import { edit, reloadWithServiceWorker, sendMemos, shown, startServer } from "./app.ts";
import { openSmallPage, startSmallServer } from "./test/small-page.ts";

vi.mock("node:child_process", { spy: true });
const { spawn: realSpawn } =
  await vi.importActual<typeof import("node:child_process")>("node:child_process");

describe("サーバを出す", () => {
  // vite の代わりに、code を動かす
  const runInstead = (code: string) =>
    vi.mocked(spawn).mockImplementationOnce(() => realSpawn(process.execPath, ["-e", code]));
  // 空いているポート
  async function freePort(): Promise<number> {
    const server = await startSmallServer();
    server.close();
    return server.port;
  }
  const serveOn = (port: number) =>
    `require("node:http").createServer((_, response) => response.end()).listen(${port}, "localhost")`;

  it.each([
    ["ビルドしたアプリ", {}, "preview"],
    ["開発用のもの", { dev: true }, "dev"],
  ])("%sを出し、応えるようになったら返し、stop で止まる", async (_, options, command) => {
    const port = await freePort();
    runInstead(`setTimeout(() => ${serveOn(port)}, 300)`);
    const server = await startServer(port, options);
    expect(vi.mocked(spawn).mock.lastCall?.[1]).toContain(command);
    expect((await fetch(server.url)).ok).toBe(true);
    await server.stop();
    await expect(fetch(server.url)).rejects.toThrow();
  });

  it("ポートが使われていれば、そこにあるものを相手にせず、投げる", async () => {
    const other = await startSmallServer();
    onTestFinished(() => void other.close());
    await expect(startServer(other.port)).rejects.toThrow(`Port ${other.port} is taken`);
    expect(spawn).not.toHaveBeenCalled();
  });

  it("出したものが応えないまま終わったら、待ち続けずに投げる", async () => {
    const port = await freePort();
    runInstead("process.exit(1)");
    await expect(startServer(port)).rejects.toThrow(`The server on port ${port} stopped`);
  });

  it("決めた時間を過ぎたら、スクリプトごと終わらせる", async () => {
    const exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const port = await freePort();
    runInstead(serveOn(port));
    const server = await startServer(port, { minutes: 10 / MINUTE_MS });
    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1));
    expect(error).toHaveBeenCalledWith(expect.stringMatching(/^Stopped after/));
    await server.stop();
  });
});

describe("画面とサーバを使う", () => {
  let page: Awaited<ReturnType<typeof openSmallPage>>;
  beforeAll(async () => {
    page = await openSmallPage();
  });
  afterAll(() => page?.close());
  beforeEach(async () => {
    await page.show("");
    page.server.received.length = 0;
  });

  const sent = () => page.server.received.map(({ body }) => JSON.parse(body));

  it("新しいメモは、足りない項目を補い、前のものほど新しい時刻で、今の版の印を付けて送り、その ID を返す", async () => {
    const ids = await sendMemos(page.tab, [{ body: "1つ目" }, { body: "2つ目" }]);
    const [first, second] = sent();
    expect(page.server.received.map(({ method, url }) => `${method} ${url}`)).toEqual(
      ids.map((id) => `PATCH /api/app/memos/${id}`),
    );
    expect(page.server.received[0].headers).toMatchObject({ "x-meep-build": "a" });
    expect(first).toMatchObject({ body: "1つ目", trashedAt: null, categoryId: null, images: [] });
    expect(first.changed).toEqual(["body", "updatedAt"]);
    expect(first.updatedAt).toBe(first.createdAt);
    expect(second.createdAt).toBe(first.createdAt - MINUTE_MS);
    expect(second.changeToken).not.toBe(first.changeToken);
  });

  it("ID を渡すと、そのメモの、渡した項目だけを変えたことにする。版の印も選べる", async () => {
    const memo = { id: "m1", trashedAt: 5, createdAt: 3, updatedAt: 4 };
    expect(await sendMemos(page.tab, [memo], "b")).toEqual(["m1"]);
    expect(page.server.received[0].headers).toMatchObject({ "x-meep-build": "b" });
    const [{ changed, ...fields }] = sent();
    expect(changed).toEqual(["trashedAt", "createdAt", "updatedAt"]);
    expect(fields).toMatchObject({ trashedAt: 5, createdAt: 3, updatedAt: 4 });
  });

  it("サーバが断ったら、理由と一緒に投げる", async () => {
    Object.assign(page.server.answer, { status: 409, body: "Outdated" });
    onTestFinished(() => void Object.assign(page.server.answer, { status: 200, body: "{}" }));
    await expect(sendMemos(page.tab, [{ body: "古い" }])).rejects.toThrow("409 Outdated");
  });

  const card = (body: string) =>
    `<article><textarea aria-label="メモ">${body}</textarea></article>`;

  it("本文が合うカードだけを直す。まだなければ、出るのを待つ", async () => {
    await page.show(card("別のメモ"));
    const edited = edit(page.tab, "届くメモ", "直した");
    await page.show(card("別のメモ") + card("届くメモ"));
    await edited;
    expect(await shown(page.tab)).toEqual(["別のメモ", "直した"]);
  });

  it("直すカードがいつまでも出なければ、あきらめて投げる", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    onTestFinished(() => void vi.useRealTimers());
    const edited = edit(page.tab, "来ないメモ", "直した");
    vi.setSystemTime(Date.now() + MINUTE_MS);
    await expect(edited).rejects.toThrow('No memo "来ないメモ" on the screen');
  });

  it("Service Worker が動き出すのを待ってから読み直すので、読み直した画面には付いている", async () => {
    onTestFinished(async () => {
      await page.tab.evaluate(async () =>
        (await navigator.serviceWorker.getRegistration())!.unregister(),
      );
      await page.tab.reload();
    });
    await page.tab.evaluate(() => void navigator.serviceWorker.register("/sw.js"));
    await reloadWithServiceWorker(page.tab);
    expect(await page.tab.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  });
});
