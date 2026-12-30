import { beforeEach, describe, expect, it, vi } from "vitest";
import { stubBrowser } from "../../test/browser";
import { idle, useFakeClock, advanceClock } from "../../test/clock";
import { SIGN_OUT_WAIT_MS } from "./edit-locks";

// 端末の保存の代わり。接続を閉じたかだけを使う
let closed = false;
vi.mock("#shared/db", () => ({ isClosed: () => closed }));

beforeEach(() => {
  useFakeClock();
  stubBrowser();
  // 書き込みの印とロックはファイルの中に持つため、テストごとに読み込み直す
  vi.resetModules();
  closed = false;
});

async function load() {
  return { ...(await import("./retry-write")), ...(await import("./edit-locks")) };
}

// 書き込みの代わり。呼ばれるたびに、results の値を順に返す(尽きたら書けたとする)
function writes(...results: (boolean | undefined)[]) {
  return vi.fn(() => {
    const result = results.length > 0 ? results.shift() : true;
    return result === undefined ? undefined : Promise.resolve(result);
  });
}

// 全てのタブの書き込みを待ち終えたら、書けていない ID を入れる
function startWaiting(waitForEditsInAllTabs: () => Promise<string[]>): { result?: string[] } {
  const state: { result?: string[] } = {};
  void waitForEditsInAllTabs().then((ids) => (state.result = ids));
  return state;
}

describe("書き込みと書き直し(writeWithRetry)", () => {
  it("書けたら、書き直さない", async () => {
    const { writeWithRetry, RETRY_DELAY_MS } = await load();
    const write = writes(true);
    writeWithRetry("a", write);
    await advanceClock(RETRY_DELAY_MS * 3);
    expect(write).toHaveBeenCalledOnce();
  });

  it("書けなければ、少し置いて、書けるまで書き直す", async () => {
    const { writeWithRetry, RETRY_DELAY_MS } = await load();
    const write = writes(false, false, true);
    writeWithRetry("a", write);
    await idle();
    await advanceClock(RETRY_DELAY_MS - 1);
    expect(write).toHaveBeenCalledOnce();
    await advanceClock(1);
    expect(write).toHaveBeenCalledTimes(2);
    await advanceClock(RETRY_DELAY_MS * 3);
    expect(write).toHaveBeenCalledTimes(3);
  });

  it("書き直すときに書くものがなければ、やめる", async () => {
    const { writeWithRetry, waitForEditsInAllTabs, RETRY_DELAY_MS } = await load();
    const write = writes(false, undefined);
    writeWithRetry("a", write);
    await idle();
    await advanceClock(RETRY_DELAY_MS);
    const waiting = startWaiting(waitForEditsInAllTabs);
    // ロックを待ち始めてから進める(待ちきれずにやめる長さも超えるため)
    await idle();
    await advanceClock(RETRY_DELAY_MS * 3);
    expect(write).toHaveBeenCalledTimes(2);
    expect(waiting.result).toEqual([]);
  });

  it("同じ ID で始め直したら、前の書き込みは書き直さない(結果が後から届いても)", async () => {
    const { writeWithRetry, RETRY_DELAY_MS } = await load();
    let fail!: (written: boolean) => void;
    const first = vi.fn(() => new Promise<boolean>((resolve) => (fail = resolve)));
    writeWithRetry("a", first);
    const second = writes(true);
    writeWithRetry("a", second);
    fail(false);
    await advanceClock(RETRY_DELAY_MS * 3);
    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();
  });

  it("書き直しを待っている間に、同じ ID で始め直したら、前の書き直しはやめる", async () => {
    const { writeWithRetry, RETRY_DELAY_MS } = await load();
    const first = writes(false);
    writeWithRetry("a", first);
    await idle();
    writeWithRetry("a", writes(true));
    await advanceClock(RETRY_DELAY_MS * 3);
    expect(first).toHaveBeenCalledOnce();
  });

  it("やめたら(cancelRetry)、書き直さず、サインアウトも待たせない", async () => {
    const { writeWithRetry, cancelRetry, waitForEditsInAllTabs, RETRY_DELAY_MS } = await load();
    const write = writes(false);
    writeWithRetry("a", write);
    await idle();
    cancelRetry("a");
    const waiting = startWaiting(waitForEditsInAllTabs);
    // ロックを待ち始めてから進める(待ちきれずにやめる長さも超えるため)
    await idle();
    await advanceClock(RETRY_DELAY_MS * 3);
    expect(write).toHaveBeenCalledOnce();
    expect(waiting.result).toEqual([]);
  });

  it("端末の接続を閉じた後に書けなければ、書き直さず、失敗とせず、サインアウトも待たせない", async () => {
    const { writeWithRetry, waitForEditsInAllTabs, onFailedWritesChanged, RETRY_DELAY_MS } =
      await load();
    const failing = vi.fn();
    onFailedWritesChanged(failing);
    closed = true;
    const write = writes(false);
    writeWithRetry("a", write);
    await idle();
    expect(failing).not.toHaveBeenCalledWith(true);
    const waiting = startWaiting(waitForEditsInAllTabs);
    // ロックを待ち始めてから進める(待ちきれずにやめる長さも超えるため)
    await idle();
    await advanceClock(RETRY_DELAY_MS * 3);
    expect(write).toHaveBeenCalledOnce();
    expect(waiting.result).toEqual([]);
  });
});

describe("サインアウトの待ち(edit-locks.ts)", () => {
  it("書き込んでいる最中は待たせ、書けたら待ち終える", async () => {
    const { writeWithRetry, waitForEditsInAllTabs } = await load();
    let finish!: (written: boolean) => void;
    writeWithRetry("a", () => new Promise<boolean>((resolve) => (finish = resolve)));
    const waiting = startWaiting(waitForEditsInAllTabs);
    await idle();
    expect(waiting.result).toBeUndefined();
    finish(true);
    await idle();
    expect(waiting.result).toEqual([]);
  });

  it("書き直しで書けたら、待ち終える", async () => {
    const { writeWithRetry, waitForEditsInAllTabs, RETRY_DELAY_MS } = await load();
    writeWithRetry("a", writes(false, true));
    await idle();
    const waiting = startWaiting(waitForEditsInAllTabs);
    await idle();
    expect(waiting.result).toBeUndefined();
    await advanceClock(RETRY_DELAY_MS);
    expect(waiting.result).toEqual([]);
  });

  it("書けないままなら、待ちきれずに、その ID を書けていないものとして返す", async () => {
    const { writeWithRetry, waitForEditsInAllTabs } = await load();
    writeWithRetry("a", writes(false, false, false, false));
    await idle();
    const waiting = startWaiting(waitForEditsInAllTabs);
    await advanceClock(SIGN_OUT_WAIT_MS);
    expect(waiting.result).toEqual(["a"]);
  });

  it("メモの編集の印(setEditing)を外しても、書き直しを待っている間は待たせる(別々に持つ)", async () => {
    const { writeWithRetry, setEditing, waitForEditsInAllTabs } = await load();
    writeWithRetry("a", writes(false));
    await idle();
    setEditing(true);
    setEditing(false);
    const waiting = startWaiting(waitForEditsInAllTabs);
    await idle();
    expect(waiting.result).toBeUndefined();
  });
});
