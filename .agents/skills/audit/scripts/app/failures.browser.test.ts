import { afterAll, beforeAll, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { SECOND_MS } from "../../../../../shared/time.ts";
import { newDevice, openTab } from "./app.ts";
import {
  answerWith,
  blockLocalStorage,
  failReads,
  failUpdates,
  failWrites,
  holdAnswers,
  holdFirstRequest,
  intercept,
  slowDown,
} from "./failures.ts";
import { openSmallPage } from "../test/small-page.ts";

let page: Awaited<ReturnType<typeof openSmallPage>>;
beforeAll(async () => {
  page = await openSmallPage();
});
afterAll(() => page?.close());
beforeEach(() => void (page.server.received.length = 0));

// 画面から送り、返ってきた状態コードを返す
const request = (path = "/memos") =>
  page.tab.evaluate((path) => fetch(path).then(({ status }) => status), path);

it("url に合うものにだけ、サーバに届けずに答え、終えると元に戻る", async () => {
  const restore = await answerWith(page.device, "**/memos", 500, { "retry-after": "600" });
  expect([await request("/memos"), await request("/images")]).toEqual([500, 200]);
  expect(
    await page.tab.evaluate(async () => (await fetch("/memos")).headers.get("retry-after")),
  ).toBe("600");
  expect(page.server.received.map(({ url }) => url)).toEqual(["/images"]);
  await restore();
  expect(await request("/memos")).toBe(200);
});

it("本文は、渡したものを JSON で返し、省けば空のオブジェクトにする", async () => {
  const bodyOf = (path: string) =>
    page.tab.evaluate(async (path) => (await fetch(path)).json(), path);
  onTestFinished(await answerWith(page.device, "**/memos", 429, {}, { error: "locked" }));
  onTestFinished(await answerWith(page.device, "**/images", 500));
  expect([await bodyOf("/memos"), await bodyOf("/images")]).toEqual([{ error: "locked" }, {}]);
});

it("処理が失敗しても、スクリプトを止めずに、理由を出す", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const restore = await intercept(page.device, "**/memos", async (route) => {
    await route.abort();
    throw new Error("the tab is gone");
  });
  await expect(request()).rejects.toThrow("Failed to fetch");
  await vi.waitFor(() =>
    expect(log).toHaveBeenCalledWith(expect.stringContaining("/memos"), "the tab is gone"),
  );
  await restore();
});

it("応答を持っておく間は、サーバに届いていて、画面には返らない。放すと返り、後のものには何もしない", async () => {
  const held = await holdAnswers(page.device, "**/memos");
  let answered = false;
  const waiting = request().then((status) => {
    answered = true;
    return status;
  });
  await held.arrived;
  expect(page.server.received).toHaveLength(1);
  expect(await request("/images")).toBe(200);
  expect(answered).toBe(false);
  await held.release();
  expect(await waiting).toBe(200);
  // ブラウザが、持っておいたものを、もう一度サーバに送ってはいない
  expect(page.server.received).toHaveLength(2);
  expect(await request()).toBe(200);
  // まだ間に入っていれば、オフラインの端末からも届いてしまう
  await page.device.setOffline(true);
  onTestFinished(() => page.device.setOffline(false));
  await expect(request()).rejects.toThrow("Failed to fetch");
});

it("リクエストを持っておく間は、サーバに届かない。放すと届き、画面に答えが返る", async () => {
  const held = await holdFirstRequest(page.device, "**/memos");
  const waiting = request();
  await held.arrived;
  expect(await request("/images")).toBe(200);
  expect(page.server.received.map(({ url }) => url)).toEqual(["/images"]);
  await held.release();
  expect(await waiting).toBe(200);
  expect(page.server.received.map(({ url }) => url)).toEqual(["/images", "/memos"]);
});

it("放すときに、サーバの答えを待っているものや、放した後に来たものがあっても、ブラウザがもう一度送ることはない", async () => {
  const answers = new Map(["/slow1", "/slow2"].map((url) => [url, Promise.withResolvers<void>()]));
  page.server.answer.until = (url) => answers.get(url)?.promise;
  onTestFinished(() => void delete page.server.answer.until);
  const reached = (count: number) =>
    vi.waitFor(() => expect(page.server.received).toHaveLength(count));
  const held = await holdAnswers(page.device, "**/{memos,slow*}");
  const [memos, slow1] = [request("/memos"), request("/slow1")];
  await held.arrived;
  await reached(2);
  const released = held.release();
  const slow2 = request("/slow2");
  await reached(3);
  // 早く外していれば、答えた後の、次の通信が終わるまでに、もう一度送られる
  for (const answer of [memos, slow1]) {
    if (answer === slow1) answers.get("/slow1")!.resolve();
    expect(await answer).toBe(200);
    await request("/images");
  }
  answers.get("/slow2")!.resolve();
  await released;
  expect(await slow2).toBe(200);
  const slow = page.server.received.map(({ url }) => url).filter((url) => url.startsWith("/slow"));
  expect(slow).toEqual(["/slow1", "/slow2"]);
});

it("持っておいたものをサーバに届けられなくても、放すのは終わり、スクリプトを止めずに、理由を出す", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const unhandled = vi.fn();
  process.on("unhandledRejection", unhandled);
  onTestFinished(() => void process.off("unhandledRejection", unhandled));
  const held = await holdFirstRequest(page.device, "http://localhost:1/**");
  await page.tab.evaluate(() => void fetch("http://localhost:1/memos").catch(() => {}));
  await held.arrived;
  await held.release();
  await new Promise(setImmediate);
  expect(unhandled).not.toHaveBeenCalled();
  expect(log).toHaveBeenCalledWith(
    "[http://localhost:1/memos] not handled:",
    expect.stringContaining("ECONNREFUSED"),
  );
});

it("画面が待つのをやめた後に放したリクエストも、中身ごと、同じ所へ後から送ったものに追い越されて届く", async () => {
  const held = await holdFirstRequest(page.device, "**/memos");
  await page.tab.evaluate(() => {
    const giving = new AbortController();
    const init = { method: "PATCH", body: "前", signal: giving.signal };
    const given = fetch("/memos", init).catch((error) => error.name);
    Object.assign(window, { giveUp: () => (giving.abort(), given) });
  });
  await held.arrived;
  const giveUp = () => (window as unknown as { giveUp: () => Promise<string> }).giveUp();
  expect(await page.tab.evaluate(giveUp)).toBe("AbortError");
  await page.tab.evaluate(() => fetch("/memos", { method: "PATCH", body: "後" }));
  await held.release();
  expect(page.server.received.map(({ body }) => body)).toEqual(["後", "前"]);
});

it("応答を放す前に端末を閉じていても、スクリプトを止めない", async () => {
  const unhandled = vi.fn();
  process.on("unhandledRejection", unhandled);
  onTestFinished(() => void process.off("unhandledRejection", unhandled));
  const device = await newDevice(page.browser);
  const held = await holdAnswers(device, "**/memos");
  await device.close();
  await held.release();
  // 投げたことが知らされるのは、今の処理が全て終わった後
  await new Promise(setImmediate);
  expect(unhandled).not.toHaveBeenCalled();
});

// 端末の保存に書き、読む。失敗したら、その理由の名前
const write = (value: string) =>
  page.tab.evaluate(async (value) => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const opening = indexedDB.open("test");
      opening.addEventListener("upgradeneeded", () => opening.result.createObjectStore("memos"));
      opening.addEventListener("success", () => resolve(opening.result));
    });
    return new Promise<string>((resolve) => {
      const tx = db.transaction("memos", "readwrite");
      tx.objectStore("memos").put(value, "m1");
      // 打った文字を残す書き込み(keepUnsaved)と同じく、すぐ締め切る
      tx.commit();
      tx.addEventListener("complete", () => resolve("written"));
      tx.addEventListener("abort", () => resolve("aborted"));
    }).finally(() => db.close());
  }, value);
const read = (method: "get" | "getAll") =>
  page.tab.evaluate(async (method) => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const opening = indexedDB.open("test");
      opening.addEventListener("success", () => resolve(opening.result));
    });
    try {
      const request = db.transaction("memos").objectStore("memos")[method]("m1");
      return await new Promise((resolve) =>
        request.addEventListener("success", () => resolve([request.result].flat()[0])),
      );
    } catch (error) {
      return (error as DOMException).name;
    } finally {
      db.close();
    }
  }, method);

it("端末への書き込みは、何度始めても、戻すまで何も残さない", async () => {
  expect(await write("前")).toBe("written");
  await failWrites(page.tab);
  const restore = await failWrites(page.tab);
  expect([await write("途中"), await read("get")]).toEqual(["aborted", "前"]);
  await restore();
  expect([await write("後"), await read("get")]).toEqual(["written", "後"]);
});

it("端末からの読み出しは、読み直しても失敗し、戻して読み直すと読める", async () => {
  await write("メモ");
  const restore = await failReads(page.tab);
  expect([await read("get"), await read("getAll")]).toEqual(["UnknownError", "UnknownError"]);
  await page.tab.reload();
  expect(await read("get")).toBe("UnknownError");
  await restore();
  await page.tab.reload();
  expect(await read("get")).toBe("メモ");
});

it("新しい版への切り替えが失敗する", async () => {
  await failUpdates(page.tab);
  const updated = page.tab.evaluate(() => ServiceWorkerRegistration.prototype.update.call(null));
  await expect(updated).rejects.toThrow("no update");
});

it("遅くした間は、画面の処理に長くかかり、戻すと元の速さになる", async () => {
  const work = () =>
    page.tab.evaluate(() => {
      const start = performance.now();
      // 短すぎると、途切れた間に終わってしまう
      for (let i = 0; i < 1e8; i++) Math.sqrt(i);
      return performance.now() - start;
    });
  // PC が忙しくて揺れても間違えないように、20倍より小さく見る
  const limit = 5 * (await work());
  const restore = await slowDown(page.tab);
  // PC が忙しいと、遅くする働きは、いつでも途切れることがある(始めを待っても防げない)。途切れた回は、測り直す。
  // 1回は長くても1.3秒ほど(2026-12-26)で、何度か測れるだけ待つ
  await expect.poll(work, { timeout: 5 * SECOND_MS }).toBeGreaterThan(limit);
  await restore();
  // 戻した後は、測り直さない(戻っていなくても、途切れた回に当たると通ってしまう)
  expect(await work()).toBeLessThan(limit);
});

it("localStorage に書けない端末では、次に開いたタブから、書くと失敗する", async () => {
  const device = await newDevice(page.browser);
  onTestFinished(() => device.close());
  await blockLocalStorage(device);
  const tab = await openTab(device, page.server.url);
  await expect(tab.evaluate(() => localStorage.setItem("theme", "dark"))).rejects.toThrow(
    "Blocked",
  );
});
