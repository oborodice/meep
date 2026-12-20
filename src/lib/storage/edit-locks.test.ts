import { beforeEach, describe, expect, it, vi } from "vitest";
import { stubBrowser } from "../../test/browser";
import { idle, useFakeClock, advanceClock } from "../../test/clock";

type EditLocks = typeof import("./edit-locks");

beforeEach(() => {
  useFakeClock();
  stubBrowser();
});

// タブの代わり。持っているロックはファイルの中にあるため、読み込み直して別のタブにする
async function openTab(): Promise<EditLocks> {
  vi.resetModules();
  return import("./edit-locks");
}

// 待ち終えたら、返した ID を入れる
function startWaiting(tab: EditLocks): { result?: string[] } {
  const state: { result?: string[] } = {};
  void tab.waitForEditsInAllTabs().then((ids) => (state.result = ids));
  return state;
}

describe("全てのタブの編集を待つ(waitForEditsInAllTabs)", () => {
  it("編集中のタブがなければ、すぐ空で待ち終える", async () => {
    const tab = await openTab();
    const waiting = startWaiting(tab);
    await idle();
    expect(waiting.result).toEqual([]);
  });

  it("ほかのタブが編集中の間は待ち、編集中でなくなったら空で待ち終える", async () => {
    const other = await openTab();
    other.setEditing(true);
    const waiting = startWaiting(await openTab());
    await advanceClock(5_000);
    expect(waiting.result).toBeUndefined();
    other.setEditing(false);
    await idle();
    expect(waiting.result).toEqual([]);
  });

  it("メモの編集(setEditing)とほかの書き込み(setWriting)は別々に持ち、両方終わるまで待つ", async () => {
    const other = await openTab();
    other.setEditing(true);
    other.setWriting(true);
    other.setEditing(false);
    const waiting = startWaiting(await openTab());
    await advanceClock(5_000);
    expect(waiting.result).toBeUndefined();
    other.setWriting(false);
    await idle();
    expect(waiting.result).toEqual([]);
  });

  it("待つ間に編集を始めたタブ(ロックの順番待ち)も、編集中でなくなるまで待つ", async () => {
    const first = await openTab();
    first.setEditing(true);
    const waiting = startWaiting(await openTab());
    await idle();
    const second = await openTab();
    second.setEditing(true);
    first.setEditing(false);
    await advanceClock(5_000);
    expect(waiting.result).toBeUndefined();
    second.setEditing(false);
    await idle();
    expect(waiting.result).toEqual([]);
  });

  it("続けて編集中と伝えても、1度編集中でなくなれば待ち終える(ロックを重ねて持たない)", async () => {
    const other = await openTab();
    other.setEditing(true);
    other.setEditing(true);
    other.setEditing(false);
    const waiting = startWaiting(await openTab());
    await idle();
    expect(waiting.result).toEqual([]);
  });

  it("書けていないメモがあれば、10秒で待つのをやめ、全てのタブの分の ID を、重ねずに返す(サインアウトが終わらなくならないように)", async () => {
    const first = await openTab();
    first.setEditing(true);
    first.setWriteFailed("a", true);
    first.setWriteFailed("b", true);
    const second = await openTab();
    second.setWriteFailed("a", true);
    const waiting = startWaiting(await openTab());
    await advanceClock(9_000);
    expect(waiting.result).toBeUndefined();
    await advanceClock(1_000);
    expect(waiting.result?.toSorted()).toEqual(["a", "b"]);
  });

  it("書けていないメモがなければ、10秒を過ぎても、編集中でなくなるまで待つ", async () => {
    const other = await openTab();
    other.setEditing(true);
    other.setWriteFailed("a", true);
    other.setWriteFailed("a", false);
    const waiting = startWaiting(await openTab());
    await advanceClock(25_000);
    expect(waiting.result).toBeUndefined();
    other.setEditing(false);
    await idle();
    expect(waiting.result).toEqual([]);
  });
});

describe("書けていない書き込みがあるかの知らせ(onFailedWritesChanged)", () => {
  it("このタブに、書けていないメモ・カテゴリが1つでも残っているかを伝える", async () => {
    const tab = await openTab();
    const seen: boolean[] = [];
    tab.onFailedWritesChanged((failing) => seen.push(failing));
    tab.setWriteFailed("a", true);
    tab.setWriteFailed("b", true);
    tab.setWriteFailed("a", false);
    tab.setWriteFailed("b", false);
    expect(seen).toEqual([true, true, true, false]);
  });

  it("編集中・書き込み中のロックは、書けていない書き込みと数えない", async () => {
    const tab = await openTab();
    const seen: boolean[] = [];
    tab.onFailedWritesChanged((failing) => seen.push(failing));
    tab.setEditing(true);
    tab.setWriting(true);
    tab.setWriteFailed("a", false);
    expect(seen).toEqual([false]);
  });
});
