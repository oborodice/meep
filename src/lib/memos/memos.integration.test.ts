import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Memo } from "#shared/memo";
import { memo } from "#shared/test/memo";
import { stubBrowser, type Browser } from "../../test/browser";
import { idle, useFakeClock, wait } from "../../test/clock";

// 書いた・直した時刻(Date.now)。偽の時計で、この時刻から始める
const NOW = 1_000_000;

type Memos = (typeof import("./memos.svelte"))["memos"];

// ブラウザの代わり。テストごとに load で置き直す
let browser: Browser;

beforeEach(() => {
  // 保存までの間(0.5秒)と取り消せる間(5秒)を待たずに進め、時刻も決めるため、偽の時計を使う
  useFakeClock(NOW);
  // memos.svelte.ts は、一覧や保存を待っている編集をファイルの中に持つため、テストごとに読み込み直す
  vi.resetModules();
});

afterEach(() => {
  vi.useRealTimers();
});

// ブラウザの仕組みを置いてから、画面のメモの状態と、それが使う補助を読み込む(読み込み直した同じものを使うため、まとめて読み込む)
async function load() {
  browser = stubBrowser();
  return {
    ...(await import("./memos.svelte")),
    ...(await import("#shared/db")),
    ...(await import("../../test/watch.svelte")),
    helpers: await import("#shared/test/memos"),
  };
}

// 書いた時刻を決めたメモ(並び順を確かめるため)
function writtenAt(id: string, createdAt: number, body = id): Memo {
  return memo(id, body, { createdAt, updatedAt: createdAt });
}

// 本文と直した時刻だけ変えたメモ(書いた時刻はそのまま)
function editedAt(id: string, createdAt: number, body: string, updatedAt = NOW): Memo {
  return { ...writtenAt(id, createdAt, body), updatedAt };
}

// 一覧の中の、そのIDのメモ
function inList(memos: Memos, id: string): Memo | undefined {
  return memos.list.find((memo) => memo.id === id);
}

function ids(list: readonly Memo[]): string[] {
  return list.map((memo) => memo.id);
}

// 3つのメモを、端末に送り終えた状態で置き、一覧に読み込む(新しい順に c・b・a)
async function loadThree() {
  const loaded = await load();
  for (const [i, id] of ["a", "b", "c"].entries())
    await loaded.helpers.saveSent(writtenAt(id, i + 1));
  await loaded.memos.load();
  return loaded;
}

describe("読み込み", () => {
  it("端末のメモを、書いた時刻の新しい順に並べる", async () => {
    const { memos } = await loadThree();
    expect(ids(memos.list)).toEqual(["c", "b", "a"]);
  });

  it("読み込む前に書いたメモは残し、端末にあっても重ねない", async () => {
    const { memos, helpers } = await load();
    const added = memos.add("先に書いた");
    await idle();
    await helpers.saveSent(writtenAt("a", 1));

    await memos.load();
    expect(ids(memos.list)).toEqual([added.id, "a"]);
  });

  it("読み終えたかは、読み終えたときに立ち、画面に伝わる(メモがなくても立つ)", async () => {
    const { memos, watch, flushSync } = await load();
    const seen = watch(() => memos.loaded);
    await memos.load();
    flushSync();
    expect(seen).toEqual([false, true]);
  });
});

describe("書く", () => {
  it("一覧の先頭に足し、端末に保存して送信待ちに積み、ほかのタブに知らせる", async () => {
    const { memos, getMemo, getOutbox, helpers } = await loadThree();
    const added = memos.add("本文");
    expect(added).toEqual({
      id: expect.any(String),
      body: "本文",
      createdAt: NOW,
      updatedAt: NOW,
      trashedAt: null,
    });
    expect(ids(memos.list)).toEqual([added.id, "c", "b", "a"]);

    await idle();
    expect(await getMemo(added.id)).toEqual(added);
    expect(await getOutbox()).toEqual([helpers.entry(added.id, "put")]);
    expect(browser.otherTabs.posted).toEqual([{ saved: [added], deleted: [] }]);
  });
});

describe("編集", () => {
  it("一覧にはすぐ出し、端末への保存は入力が0.5秒止まってから1回だけ行う", async () => {
    const { memos, getMemo, getOutbox, helpers } = await loadThree();
    memos.update("a", { body: "1回目" });
    expect(inList(memos, "a")).toEqual(editedAt("a", 1, "1回目"));

    // 偽の時計は、進めた分だけ今の時刻(Date.now)も進む
    await wait(300);
    memos.update("a", { body: "2回目" });
    await wait(499);
    expect(await getMemo("a")).toEqual(writtenAt("a", 1));
    expect(browser.otherTabs.posted).toEqual([]);

    await wait(1);
    const saved = editedAt("a", 1, "2回目", NOW + 300);
    expect(await getMemo("a")).toEqual(saved);
    expect(await getOutbox()).toEqual([helpers.entry("a", "put")]);
    expect(browser.otherTabs.posted).toEqual([{ saved: [saved], deleted: [] }]);
  });

  it("別々のメモを続けて編集しても、それぞれ保存する", async () => {
    const { memos, getMemo } = await loadThree();
    memos.update("a", { body: "aの編集" });
    await wait(100);
    memos.update("b", { body: "bの編集" });

    await wait(500);
    expect((await getMemo("a"))?.body).toBe("aの編集");
    expect((await getMemo("b"))?.body).toBe("bの編集");
  });
});

describe("相手がないとき", () => {
  it.each([
    ["一覧にないメモを編集する", (memos: Memos) => memos.update("unknown", { body: "本文" })],
    ["一覧にないメモを消す", (memos: Memos) => memos.remove("unknown")],
    ["一覧にないメモをすぐ消す", (memos: Memos) => memos.removeNow("unknown")],
    ["消したものがないのに取り消す", (memos: Memos) => memos.undoRemove()],
    [
      "このタブにないメモの削除を受け取る",
      (memos: Memos) => memos.applyRemote({ saved: [], deleted: ["unknown"] }),
    ],
  ])("%s と、何もしない", async (_, act) => {
    const { memos } = await loadThree();
    act(memos);
    await wait(5000);
    expect(memos.list).toEqual([writtenAt("c", 3), writtenAt("b", 2), writtenAt("a", 1)]);
    expect(memos.removed).toBeNull();
    expect(browser.otherTabs.posted).toEqual([]);
  });
});

describe("消す", () => {
  it("一覧からすぐ外して取り消しを出し、5秒たったら端末から消して送信待ちに積み、ほかのタブに知らせる", async () => {
    const { memos, getMemo, getOutbox, helpers } = await loadThree();
    memos.remove("b");
    expect(ids(memos.list)).toEqual(["c", "a"]);
    expect(memos.removed).toEqual(writtenAt("b", 2));

    await wait(4999);
    expect(await getMemo("b")).toEqual(writtenAt("b", 2));
    expect(await getOutbox()).toEqual([]);

    await wait(1);
    expect(memos.removed).toBeNull();
    expect(await getMemo("b")).toBeUndefined();
    expect(await getOutbox()).toEqual([helpers.entry("b", "delete")]);
    expect(browser.otherTabs.posted).toEqual([{ saved: [], deleted: ["b"] }]);
  });

  it("取り消すと、元の位置に戻り、5秒たっても消さない", async () => {
    const { memos, getMemo } = await loadThree();
    memos.remove("b");
    memos.undoRemove();
    expect(ids(memos.list)).toEqual(["c", "b", "a"]);
    expect(memos.removed).toBeNull();

    await wait(5000);
    expect(await getMemo("b")).toEqual(writtenAt("b", 2));
    expect(browser.otherTabs.posted).toEqual([]);
  });

  it("取り消した後に別のメモを消しても、そのメモは5秒の間取り消せる(前の5秒は引き継がない)", async () => {
    const { memos, getMemo } = await loadThree();
    memos.remove("b");
    memos.undoRemove();
    await wait(1000);
    memos.remove("c");

    await wait(4999);
    expect(memos.removed?.id).toBe("c");
    expect(await getMemo("c")).toEqual(writtenAt("c", 3));
    await wait(1);
    expect(await getMemo("c")).toBeUndefined();
  });

  it("保存を待っている編集は先に保存し、取り消すと最新の内容で戻る", async () => {
    const { memos, getMemo } = await loadThree();
    memos.update("b", { body: "編集" });
    memos.remove("b");
    await idle();
    expect(await getMemo("b")).toEqual(editedAt("b", 2, "編集"));

    memos.undoRemove();
    expect(inList(memos, "b")).toEqual(editedAt("b", 2, "編集"));
  });

  it("続けて消したら、前の削除はその場で確定し、取り消せるのは後のものだけ", async () => {
    const { memos, getMemo } = await loadThree();
    memos.remove("b");
    memos.remove("c");
    await idle();
    expect(await getMemo("b")).toBeUndefined();
    expect(memos.removed?.id).toBe("c");

    memos.undoRemove();
    expect(ids(memos.list)).toEqual(["c", "a"]);
  });
});

describe("すぐ消す(空にしたカード)", () => {
  it("取り消しを出さずに端末から消し、保存を待っている編集は保存しない", async () => {
    const { memos, getMemo, getOutbox, helpers } = await loadThree();
    memos.update("b", { body: "" });
    memos.removeNow("b");
    expect(ids(memos.list)).toEqual(["c", "a"]);
    expect(memos.removed).toBeNull();

    await wait(500);
    expect(await getMemo("b")).toBeUndefined();
    expect(await getOutbox()).toEqual([helpers.entry("b", "delete")]);
    expect(browser.otherTabs.posted).toEqual([{ saved: [], deleted: ["b"] }]);
  });
});

describe("画面を離れるとき", () => {
  it.each([
    ["画面を閉じる(pagehide)", () => browser.dispatch("pagehide")],
    ["画面が裏に回る", () => browser.setVisibility("hidden")],
  ])("%s と、保存を待っている編集と、取り消せる間の削除を、その場で済ませる", async (_, leave) => {
    const { memos, getMemo } = await loadThree();
    memos.update("a", { body: "編集" });
    memos.remove("b");

    leave();
    await idle();
    expect(await getMemo("a")).toEqual(editedAt("a", 1, "編集"));
    expect(await getMemo("b")).toBeUndefined();
    expect(memos.removed).toBeNull();
  });
});

describe("受け取った変更(applyRemote)", () => {
  it("保存されたメモは、足すか置き換えて、新しい順に並べ直す", async () => {
    const { memos } = await loadThree();
    memos.applyRemote({
      saved: [writtenAt("new", 4), writtenAt("a", 1, "新しい内容")],
      deleted: [],
    });
    expect(memos.list).toEqual([
      writtenAt("new", 4),
      writtenAt("c", 3),
      writtenAt("b", 2),
      writtenAt("a", 1, "新しい内容"),
    ]);
  });

  it("削除されたメモは、一覧から外す。端末には保存しない(受け取った処理が保存するため)", async () => {
    const { memos, getMemo } = await loadThree();
    memos.applyRemote({ saved: [], deleted: ["b"] });
    expect(ids(memos.list)).toEqual(["c", "a"]);
    await idle();
    expect(await getMemo("b")).toEqual(writtenAt("b", 2));
    expect(browser.otherTabs.posted).toEqual([]);
  });

  it("入力中(保存を待っている)のメモは、上書きしない", async () => {
    const { memos, getMemo } = await loadThree();
    memos.update("a", { body: "手元の編集" });
    memos.applyRemote({ saved: [writtenAt("a", 1, "ほかの端末の内容")], deleted: [] });
    expect(inList(memos, "a")?.body).toBe("手元の編集");

    await wait(500);
    expect((await getMemo("a"))?.body).toBe("手元の編集");
  });

  it("入力中のメモがほかで削除されたら、一覧から外し、編集は保存しない", async () => {
    const { memos, getMemo } = await loadThree();
    memos.update("a", { body: "手元の編集" });
    memos.applyRemote({ saved: [], deleted: ["a"] });
    expect(ids(memos.list)).toEqual(["c", "b"]);

    await wait(500);
    expect(await getMemo("a")).toEqual(writtenAt("a", 1));
  });

  it("取り消せる間のメモがほかで削除されたら、取り消しの表示を消す", async () => {
    const { memos } = await loadThree();
    memos.remove("b");
    memos.applyRemote({ saved: [], deleted: ["b"] });
    expect(memos.removed).toBeNull();
  });

  it("取り消せる間のメモがほかで保存されても、一覧に戻さない(この後、削除が確定する)", async () => {
    const { memos } = await loadThree();
    memos.remove("b");
    memos.applyRemote({ saved: [writtenAt("b", 2, "ほかの端末の内容")], deleted: [] });
    expect(ids(memos.list)).toEqual(["c", "a"]);
    expect(memos.removed?.id).toBe("b");
  });

  it("ほかのタブからの知らせも、同じく一覧に出す", async () => {
    const { memos } = await loadThree();
    browser.otherTabs.send({ saved: [writtenAt("new", 4)], deleted: ["b"] });
    expect(ids(memos.list)).toEqual(["new", "c", "a"]);
  });
});

describe("画面に伝わる", () => {
  it("一覧の変化(書く・編集・消す・受け取る)が、画面に伝わる", async () => {
    const { memos, watch, flushSync } = await load();
    const seen = watch(() => memos.list.map((memo) => memo.body).join(","));
    const added = memos.add("1");
    flushSync();
    memos.update(added.id, { body: "2" });
    flushSync();
    memos.applyRemote({ saved: [writtenAt("x", 0)], deleted: [] });
    flushSync();
    memos.removeNow(added.id);
    flushSync();
    expect(seen).toEqual(["", "1", "2", "2,x", "x"]);
  });

  it("取り消しの表示が、画面に伝わる", async () => {
    const { memos, watch, flushSync } = await loadThree();
    const seen = watch(() => memos.removed?.id ?? null);
    memos.remove("b");
    flushSync();
    memos.undoRemove();
    flushSync();
    expect(seen).toEqual([null, "b", null]);
  });
});
