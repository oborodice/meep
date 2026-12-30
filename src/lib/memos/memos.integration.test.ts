import { deleteDB } from "idb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { inCategory, MAX_BODY_LENGTH, type Memo } from "#shared/memo";
import { MAX_IMAGES, type MemoImage } from "#shared/image";
import { silenceErrors } from "#shared/test/console";
import { loseConnection } from "#shared/test/lost-connection";
import { memo, memoImage } from "#shared/test/memo";
import { remoteMemo } from "#shared/test/memos";
import { SECOND_MS } from "#shared/time";
import { stubBrowser, type Browser } from "../../test/browser";
import { attached } from "../../test/images";
import { idle, useFakeClock, advanceClock } from "../../test/clock";
import { whenReadingAll } from "../../test/when-reading-all";
import { openNewerVersion } from "../../test/newer-version";
import { watchMemoWrites } from "../../test/watch-memo-writes";
import { writeBetweenReads } from "../../test/write-between-reads";
import { SIGN_OUT_WAIT_MS } from "../storage/edit-locks";

// 書いた・直した時刻(Date.now)。偽の時計で、この時刻から始める
const NOW = 1_000_000;

type Memos = (typeof import("./memos.svelte"))["memos"];

// 今あるカテゴリ(テストのメモが入るカテゴリ)
const CATEGORIES: ReadonlySet<string> = new Set(["c1", "c2"]);

// ブラウザの代わり。テストごとに load で置き直す
let browser: Browser;

beforeEach(() => {
  // 保存までの間と取り消しを出す間を待たずに進め、時刻も決めるため、偽の時計を使う
  useFakeClock(NOW);
  // memos.svelte.ts は、一覧や保存を待っている編集をファイルの中に持つため、テストごとに読み込み直す
  vi.resetModules();
});

// ブラウザの仕組みを置いてから、画面のメモの状態と、それが使う補助を読み込む(読み込み直した同じものを使うため、まとめて読み込む)
async function load() {
  browser = stubBrowser();
  return {
    ...(await import("./memos.svelte")),
    ...(await import("./undo-offer/undo-offer.svelte")),
    ...(await import("../storage/edit-locks")),
    ...(await import("../storage/retry-write")),
    ...(await import("#shared/take-up-just-typed")),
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
    await loaded.helpers.saveMemoSent(writtenAt(id, i + 1));
  await loaded.memos.load();
  return loaded;
}

describe("読み込み", () => {
  it("端末のメモを、書いた時刻の新しい順に並べる", async () => {
    const { memos } = await loadThree();
    expect(ids(memos.list)).toEqual(["c", "b", "a"]);
  });

  it("ゴミ箱の中のメモは、全てのメモには出さず、ゴミ箱に出す", async () => {
    const { memos, helpers } = await load();
    await helpers.saveMemoSent(writtenAt("a", 1));
    await helpers.saveMemoSent({ ...writtenAt("b", 2), trashedAt: 5 });

    await memos.load();
    expect(ids(memos.list)).toEqual(["a"]);
    expect(ids(memos.trashed)).toEqual(["b"]);
  });

  it("読み込む前に書いたメモは残し、端末にあっても重ねない", async () => {
    const { memos, helpers } = await load();
    const added = memos.add("先に書いた");
    await idle();
    await helpers.saveMemoSent(writtenAt("a", 1));

    await memos.load();
    expect(ids(memos.list)).toEqual([added.id, "a"]);
  });

  it("読み込んでいる間に書いたメモも残す", async () => {
    const { memos, helpers } = await load();
    await helpers.saveMemoSent(writtenAt("a", 1));
    const loading = memos.load();
    const added = memos.add("読み込みの間に書いた");
    await loading;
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
      categoryId: null,
      images: [],
    });
    expect(ids(memos.list)).toEqual([added.id, "c", "b", "a"]);

    await idle();
    expect(await getMemo(added.id)).toEqual(added);
    expect(await getOutbox()).toEqual([helpers.entry(added.id, "patch")]);
    expect(browser.otherTabs.posted).toEqual([{ saved: [added.id], deleted: [] }]);
  });
});

describe("画像を付けて書く", () => {
  it("画像を、渡した ID のまま付けた順にメモに持たせ、端末に残して、メモと一緒に送信待ちに積む", async () => {
    const { memos, getImage, getMemo, getOutbox, helpers } = await load();
    const added = memos.add("", null, [attached("b", 1600, 1200), attached("a", 300, 400)]);
    expect(added.body).toBe("");
    expect(added.images).toEqual([
      { id: "b", width: 1600, height: 1200, type: "image/webp" },
      { id: "a", width: 300, height: 400, type: "image/webp" },
    ]);

    await idle();
    expect(await getMemo(added.id)).toEqual(added);
    expect(await (await getImage("a", "large"))?.text()).toBe("a-large");
    expect(await (await getImage("a", "thumb"))?.text()).toBe("a-thumb");
    expect(await (await getImage("b", "large"))?.text()).toBe("b-large");
    // 送信待ちは ID の順に並ぶため、並びは比べない(画像を先に送るのは、送る処理が並べ直す)
    const outbox = await getOutbox();
    expect(outbox).toHaveLength(3);
    expect(outbox).toEqual(
      expect.arrayContaining([
        helpers.entry("a", "put", "images"),
        helpers.entry("b", "put", "images"),
        helpers.entry(added.id, "patch"),
      ]),
    );
  });

  it("端末に書けなかった画像は、メモに付けずに保存し、画面のメモからも外す(中身がどこにもない画像を指さないように)", async () => {
    const { memos, getMemo, getOutbox, helpers } = await load();
    silenceErrors();
    helpers.failImageWrites("a");
    const added = memos.add("", null, [attached("a"), attached("b")]);
    const [, b] = added.images;

    await idle();
    expect(await getMemo(added.id)).toEqual({ ...added, images: [b] });
    expect(inList(memos, added.id)!.images).toEqual([b]);
    expect(await getOutbox()).toEqual(
      expect.arrayContaining([
        helpers.entry(b.id, "put", "images"),
        helpers.entry(added.id, "patch"),
      ]),
    );
    expect(await getOutbox()).toHaveLength(2);
  });

  it("端末に書けなかった画像を、付けたときに渡したもので知らせる", async () => {
    const { memos, helpers } = await load();
    silenceErrors();
    helpers.failImageWrites("a");
    const images = [attached("a"), attached("b")];
    const onUnsaved = vi.fn();
    memos.add("本文", null, images, { onUnsaved });

    await idle();
    expect(onUnsaved).toHaveBeenCalledExactlyOnceWith([images[0]]);
  });

  it("画像を全て書けず空になったメモは、保存も送信もせず、一覧からも外す(書く欄が空のメモを追加しないのと同じ)", async () => {
    const { memos, getMemo, getOutbox, helpers } = await load();
    silenceErrors();
    helpers.failImageWrites("a");
    const added = memos.add(" ", null, [attached("a")]);

    await idle();
    expect(inList(memos, added.id)).toBeUndefined();
    expect(await getMemo(added.id)).toBeUndefined();
    expect(await getOutbox()).toEqual([]);
  });

  it("1枚を書けず、書き直している間は、書ける画像も出さない(まだ端末にない画像を読みに行き、読めなかった印を出したままにしないように)", async () => {
    const { memos, helpers, watch } = await load();
    silenceErrors();
    helpers.failImageWrites("a");
    const added = memos.add("本文", null, [attached("a"), attached("b")]);
    const seen = watch(() =>
      inList(memos, added.id)!
        .images.map(({ id }) => id)
        .join(),
    );
    await idle();
    expect(seen).toContain("");
    expect(seen.at(-1)).toBe("b");
  });

  it("外した画像だけが残っても、保存し、元に戻せるままにする(ほかの画像を書けなかったとき)", async () => {
    const { memos, getMemo, helpers } = await load();
    silenceErrors();
    helpers.failImageWrites("b");
    const { id } = memos.add("", null, [attached("a"), attached("b")]);
    memos.removeImage(id, "a");
    await idle();
    expect((await getMemo(id))!.images.map((image) => image.id)).toEqual(["a"]);
    memos.undoRemoveImages();
    expect(inList(memos, id)!.images.map((image) => image.id)).toEqual(["a"]);
  });

  it("本文があれば、画像を全て書けなくても、本文だけで保存する", async () => {
    const { memos, getMemo, helpers } = await load();
    silenceErrors();
    helpers.failImageWrites("a");
    const added = memos.add("本文", null, [attached("a")]);

    await idle();
    expect(await getMemo(added.id)).toEqual({ ...added, images: [] });
  });

  it("画像を書き終える前に1枚外しても、メモは消えずに、外した後の中身で保存する(後の保存も、画像を書き終えるのを待つ)", async () => {
    const { memos, getMemo } = await load();
    const added = memos.add("", null, [attached("a"), attached("b")]);
    const [a, b] = added.images;
    memos.removeImage(added.id, a.id);
    // 取り消しの時間が過ぎるのを待たずに、本当に外す
    browser.setVisibility("hidden");

    await idle();
    expect(inList(memos, added.id)!.images).toEqual([b]);
    expect(await getMemo(added.id)).toEqual(inList(memos, added.id));
  });
});

describe("カードで画像を付け足す・外す", () => {
  // 画像を付けたメモ b を、端末に送り終えた状態で置いて読み込む(a・c は画像なし)
  async function loadWithImages(images = [memoImage("i1"), memoImage("i2")]) {
    const loaded = await load();
    for (const [i, id] of ["a", "b", "c"].entries())
      await loaded.helpers.saveMemoSent({
        ...writtenAt(id, i + 1),
        images: id === "b" ? images : [],
      });
    await loaded.memos.load();
    return loaded;
  }

  it("付け足すと、後ろに付けた順に足し、画像を端末に残して送信待ちに積み、メモもすぐ保存して、ほかのタブに知らせる", async () => {
    const { memos, getImage, getMemo, getOutbox, helpers } = await loadWithImages();
    await memos.addImages("b", [attached("x", 30, 20), attached("y")]);
    const b = inList(memos, "b")!;
    expect(b.images).toEqual([
      memoImage("i1"),
      memoImage("i2"),
      { id: expect.any(String), width: 30, height: 20, type: "image/webp" },
      { id: expect.any(String), width: 10, height: 10, type: "image/webp" },
    ]);
    expect(b.updatedAt).toBe(NOW);
    const [x, y] = b.images.slice(2).map(({ id }) => id);

    await idle();
    expect(await getMemo("b")).toEqual(b);
    expect(await (await getImage(x, "thumb"))?.text()).toBe("x-thumb");
    expect(await (await getImage(y, "large"))?.text()).toBe("y-large");
    expect(await getOutbox()).toEqual(
      expect.arrayContaining([
        helpers.entry(x, "put", "images"),
        helpers.entry(y, "put", "images"),
        helpers.entry("b", "patch"),
      ]),
    );
    expect(await getOutbox()).toHaveLength(3);
    expect(browser.otherTabs.posted).toEqual([{ saved: ["b"], deleted: [] }]);
  });

  it("端末に書けなかった画像は、付け足さずに保存し、画面のメモからも外す", async () => {
    const { memos, getMemo, helpers } = await loadWithImages();
    silenceErrors();
    helpers.failImageWrites("x");
    memos.addImages("b", [attached("x")]);

    await idle();
    const b = { ...writtenAt("b", 2), updatedAt: NOW, images: [memoImage("i1"), memoImage("i2")] };
    expect(await getMemo("b")).toEqual(b);
    expect(inList(memos, "b")).toEqual(b);
  });

  it("端末に書けなかった画像を、付けたときに渡したもので知らせる", async () => {
    const { memos, helpers } = await loadWithImages();
    silenceErrors();
    helpers.failImageWrites("x", "y");
    const images = [attached("x"), attached("y"), attached("z")];
    const onUnsaved = vi.fn();
    memos.addImages("b", images, onUnsaved);

    await idle();
    expect(onUnsaved).toHaveBeenCalledExactlyOnceWith(images.slice(0, 2));
  });

  it("画像を全て書けず空になったメモでも、カードのメモは消さない(空のカードは、カードから離れたときに消す)", async () => {
    const { memos, getMemo, helpers } = await loadWithImages([]);
    memos.updateBody("b", "");
    silenceErrors();
    helpers.failImageWrites("x");
    memos.addImages("b", [attached("x")]);

    await idle();
    expect(inList(memos, "b")?.images).toEqual([]);
    expect(await getMemo("b")).toEqual(inList(memos, "b"));
  });

  it("付け足した画像は、メモと一緒に端末に書き終えてから、一覧に出す(出た画像は、すぐに閉じても残るように)", async () => {
    const { memos, getMemo, watch, flushSync } = await loadWithImages();
    const seen = watch(() => inList(memos, "b")!.images.length);
    const before = getMemo("b");
    const attaching = memos.addImages("b", [attached("x")]);
    const written = getMemo("b");
    await before;
    flushSync();
    expect(new Set(seen)).toEqual(new Set([2]));
    expect((await written)!.images).toHaveLength(3);
    await attaching;
    flushSync();
    expect(seen.at(-1)).toBe(3);
  });

  // 出した画像の枚数と、場所だけを空けておく枚数
  const room = (memos: Memos, id: string) =>
    [inList(memos, id)!.images.length, memos.hiddenImageCount(id)] as const;

  it("一覧に出すまでの間は、付け足した画像の枚数を伝え、出すのと同時に減らす(カードが空けておく場所が、途中で変わらないように)。ないメモは0", async () => {
    const { memos, watch, flushSync } = await loadWithImages();
    const seen = watch(() => room(memos, "b"));
    const attaching = memos.addImages("b", [attached("x"), attached("y")]);
    flushSync();
    expect(memos.hiddenImageCount("a")).toBe(0);
    expect(memos.hiddenImageCount("none")).toBe(0);
    await attaching;
    flushSync();
    // 初めは、付け足す前
    expect(seen[0]).toEqual([2, 0]);
    expect(new Set(seen.slice(1).map(([shown, hidden]) => shown + hidden))).toEqual(new Set([4]));
    expect([seen[1], seen.at(-1)]).toEqual([
      [2, 2],
      [4, 0],
    ]);
  });

  it("追加したメモの画像を、1枚ずつ書き直す間に隠しても、書けた画像の場所は空けておく", async () => {
    const { memos, helpers, watch, flushSync } = await load();
    silenceErrors();
    helpers.failImageWrites("y");
    const { id } = memos.add("本文", null, [attached("x"), attached("y")]);
    const seen = watch(() => room(memos, id));
    await idle();
    flushSync();
    expect(seen).toContainEqual([0, 2]);
    expect(seen.at(-1)).toEqual([1, 0]);
    expect(Math.min(...seen.map(([shown, hidden]) => shown + hidden))).toBe(1);
  });

  it("書き直す間に隠していても、外した画像の場所は空けておかない", async () => {
    const { memos, helpers, watch } = await load();
    silenceErrors();
    helpers.failImageWrites("y");
    const { id } = memos.add("本文", null, [attached("x"), attached("y")]);
    memos.removeImage(id, "x");
    const seen = watch(() => room(memos, id));
    await idle();
    expect(seen).toContainEqual([0, 1]);
    expect(Math.max(...seen.map(([, hidden]) => hidden))).toBe(1);
  });

  it("ブラウザに接続を閉じられた後に付け足しても、開き直して、メモと一緒に書く", async () => {
    const { memos, getMemo, getImage } = await loadWithImages([]);
    await loseConnection(() => getMemo("b"));
    await memos.addImages("b", [attached("x")]);
    expect(inList(memos, "b")!.images.map(({ id }) => id)).toEqual(["x"]);
    expect(await getMemo("b")).toEqual(inList(memos, "b"));
    expect(await (await getImage("x", "large"))?.text()).toBe("x-large");
  });

  it("データベースを消された後に付け足しても、消されたメモとは見ずに画像を出し、受け取り終えたら書き直す", async () => {
    const loaded = await loadWithImages([]);
    const { memos, getMemo, getImage, applyRemoteMemos, helpers } = loaded;
    silenceErrors();
    await loseConnection(() => getMemo("b"));
    await deleteDB(loaded.DB_NAME);
    await memos.addImages("b", [attached("x")]);
    expect(inList(memos, "b")!.images.map(({ id }) => id)).toEqual(["x"]);

    await memos.applyReceived(await applyRemoteMemos([helpers.remoteMemo("b")], 1), false);
    await advanceClock(loaded.RETRY_DELAY_MS);
    expect((await getMemo("b"))!.images.map(({ id }) => id)).toEqual(["x"]);
    expect(await (await getImage("x", "large"))?.text()).toBe("x-large");
    expect(await loaded.getOutbox()).toEqual(
      expect.arrayContaining([helpers.entry("x", "put", "images"), helpers.entry("b", "patch")]),
    );
  });

  it("2つのメモに続けて付け足しても、先に書き終えたメモの画像だけを出す", async () => {
    const { memos } = await loadWithImages([]);
    const first = memos.addImages("a", [attached("x")]);
    const second = memos.addImages("b", [attached("y")]);
    await first;
    expect(inList(memos, "a")!.images).toHaveLength(1);
    expect(inList(memos, "b")!.images).toEqual([]);
    await second;
    expect(inList(memos, "b")!.images).toHaveLength(1);
  });

  it("1枚を端末に書けず、書き直すときも、書けた画像は、メモを書き終えてから出す", async () => {
    const { memos, getMemo, helpers, watch, flushSync } = await loadWithImages([]);
    silenceErrors();
    let shownBeforeSaved = false;
    let saved = false;
    watch(() => {
      if (inList(memos, "b")!.images.length > 0 && !saved) shownBeforeSaved = true;
    });
    helpers.failImageWrites("y");
    watchMemoWrites("b", (_, tx) =>
      tx.addEventListener("complete", () => {
        flushSync();
        saved = true;
      }),
    );
    await memos.addImages("b", [attached("x"), attached("y")]);
    flushSync();
    expect([shownBeforeSaved, saved]).toEqual([false, true]);
    expect(inList(memos, "b")!.images.map(({ id }) => id)).toEqual(["x"]);
    expect(await getMemo("b")).toEqual(inList(memos, "b"));
  });

  it("1枚を端末に書けず、書き直している間に、付け足す前のメモが届いても、書けた画像は外れない", async () => {
    const { memos, getMemo, helpers } = await loadWithImages([]);
    silenceErrors();
    helpers.failImageWrites("y");
    const arrives = vi.fn(() =>
      memos.applyOutsideChanges({ saved: [writtenAt("b", 2, "届いた本文")], deleted: [] }),
    );
    watchMemoWrites("b", arrives);
    await memos.addImages("b", [attached("x"), attached("y")]);
    expect(arrives).toHaveBeenCalledOnce();
    expect(inList(memos, "b")).toMatchObject({ body: "届いた本文", images: [{ id: "x" }] });
    expect((await getMemo("b"))!.images.map(({ id }) => id)).toEqual(["x"]);
  });

  it("画像を書けたのに、メモを書けなければ、画像を出し、少し置いて書き直す", async () => {
    const { memos, getMemo, helpers, RETRY_DELAY_MS } = await loadWithImages([]);
    silenceErrors();
    helpers.failMemoWrites();
    await memos.addImages("b", [attached("x")]);
    expect(inList(memos, "b")!.images).toHaveLength(1);
    vi.restoreAllMocks();
    await advanceClock(RETRY_DELAY_MS);
    expect((await getMemo("b"))!.images).toHaveLength(1);
  });

  it("端末に書けないと分かる前に、メモを消したら、書ける画像も残さず、送らない", async () => {
    const { memos, getImage, getOutbox, helpers } = await loadWithImages([]);
    silenceErrors();
    helpers.failImageWrites("y");
    const attaching = memos.addImages("b", [attached("x"), attached("y")]);
    memos.deleteForever("b");
    expect(await attaching).toBe(0);
    await idle();
    expect(await getImage("x", "large")).toBeUndefined();
    expect(await getOutbox()).toEqual([helpers.entry("b", "delete")]);
  });

  it("書けなかった画像を知らせたときにメモを消しても、付け終えたことになる(後の画像も付けられるように)", async () => {
    const { memos, helpers } = await loadWithImages([]);
    silenceErrors();
    helpers.failImageWrites("y");
    const onUnsaved = vi.fn(() => memos.deleteForever("b"));
    expect(await memos.addImages("b", [attached("y")], onUnsaved)).toBe(0);
    expect(onUnsaved).toHaveBeenCalledOnce();
    expect(ids(memos.list)).toEqual(["c", "a"]);
  });

  it("端末からもう消されていたメモに付け足しても、画像を残さず、送らない", async () => {
    const loaded = await loadWithImages([]);
    const { memos, deleteMemo, getImage, getOutbox, helpers } = loaded;
    await loaded.applyRemoteMemos([], 0);
    await deleteMemo("b");
    await helpers.markAllSent();
    await memos.addImages("b", [attached("x")]);
    await idle();
    expect(await getImage("x", "large")).toBeUndefined();
    expect(await getOutbox()).toEqual([]);
    expect(inList(memos, "b")).toBeUndefined();
  });

  it("書き終える前に続けて付け足し、途中の画像を端末に書けなくても、ほかの画像はどれも付く", async () => {
    const { memos, getMemo, helpers } = await loadWithImages([]);
    silenceErrors();
    helpers.failImageWrites("y");
    const first = memos.addImages("b", [attached("x")]);
    memos.addImages("b", [attached("y")]);
    await first;
    memos.addImages("b", [attached("z")]);
    await idle();
    expect(inList(memos, "b")!.images.map(({ id }) => id)).toEqual(["x", "z"]);
    expect(await getMemo("b")).toEqual(inList(memos, "b"));
  });

  it("付いている画像の枚数は、付け足した・外した直後のもの(カードが、続けて付ける分の残りを数えるため)。ないメモは0", async () => {
    const { memos } = await loadWithImages();
    expect(memos.imageCount("b")).toBe(2);
    memos.addImages("b", [attached("x")]);
    expect(memos.imageCount("b")).toBe(3);
    memos.removeImage("b", "i1");
    expect(memos.imageCount("b")).toBe(2);
    expect(memos.imageCount("none")).toBe(0);
  });

  it(`上限(${MAX_IMAGES}枚)を超える分は付けず、その枚数を返し、端末にも残さない(サーバが受け付けず、送れなくなるため)`, async () => {
    const { memos, getOutbox } = await loadWithImages(
      Array.from({ length: MAX_IMAGES - 1 }, (_, i) => memoImage(`i${i}`)),
    );
    expect(await memos.addImages("b", [attached("x"), attached("y"), attached("z")])).toBe(2);
    expect(inList(memos, "b")!.images).toHaveLength(MAX_IMAGES);
    await idle();
    // 付けた1枚とメモだけを積む
    expect(await getOutbox()).toHaveLength(2);
  });

  it.each([MAX_IMAGES, MAX_IMAGES + 1])(
    "上限に達していれば(%d枚)、付けられなかった枚数を返すほかは、何もしない(直した時刻も変えず、保存もしない)",
    async (length) => {
      const full = Array.from({ length }, (_, i) => memoImage(`i${i}`));
      const { memos, getOutbox } = await loadWithImages(full);
      expect(await memos.addImages("b", [attached("x"), attached("y")])).toBe(2);
      expect(inList(memos, "b")).toEqual({ ...writtenAt("b", 2), images: full });
      await idle();
      expect(await getOutbox()).toEqual([]);
      expect(browser.otherTabs.posted).toEqual([]);
    },
  );

  it("外すと、画面ではすぐにその画像だけを除き、取り消しの時間が過ぎたら保存して、ほかのタブに知らせる", async () => {
    const { memos, getMemo, getOutbox, helpers, UNDO_OFFER_MS } = await loadWithImages([
      memoImage("i1"),
      memoImage("i2"),
      memoImage("i3"),
    ]);
    memos.removeImage("b", "i2");
    const images = [memoImage("i1"), memoImage("i3")];
    expect(inList(memos, "b")).toEqual({ ...writtenAt("b", 2), images });
    await advanceClock(UNDO_OFFER_MS - 1);
    expect(await getOutbox()).toEqual([]);
    await advanceClock(1);
    const b = { ...writtenAt("b", 2), updatedAt: NOW + UNDO_OFFER_MS, images };
    expect(inList(memos, "b")).toEqual(b);
    expect(await getMemo("b")).toEqual(b);
    expect(await getOutbox()).toEqual([helpers.entry("b", "patch")]);
    expect(browser.otherTabs.posted).toEqual([{ saved: ["b"], deleted: [] }]);
  });

  // 端末から消す決まりそのものは、端末の保存(db)のテストで確かめている。ここでは、外す・消すとつながっていることだけ
  it("付け足して、まだ送っていない画像を外すと、元に戻せる間は端末に残し、過ぎたら消して、送らない", async () => {
    const { memos, getImage, getOutbox, helpers, UNDO_OFFER_MS } = await loadWithImages([]);
    await memos.addImages("b", [attached("x")]);
    const [{ id }] = inList(memos, "b")!.images;
    await idle();
    memos.removeImage("b", id);
    await advanceClock(UNDO_OFFER_MS - 1);
    expect(await (await getImage(id, "large"))?.text()).toBe("x-large");
    await advanceClock(1);
    expect(await getImage(id, "large")).toBeUndefined();
    expect(await getImage(id, "thumb")).toBeUndefined();
    expect(await getOutbox()).toEqual([helpers.entry("b", "patch")]);
  });

  it("完全に削除すると、付いていた画像も端末から消す", async () => {
    const { memos, getImage } = await loadWithImages([]);
    await memos.addImages("b", [attached("x")]);
    const [{ id }] = inList(memos, "b")!.images;
    await idle();
    memos.deleteForever("b");
    await idle();
    expect(await getImage(id, "large")).toBeUndefined();
  });

  it("付いていない画像・もう外した画像を外そうとしても、何もしない", async () => {
    const { memos, getOutbox } = await loadWithImages();
    memos.removeImage("b", "none");
    expect(memos.removedImages).toBeNull();
    memos.removeImage("b", "i1");
    memos.removeImage("b", "i1");
    expect(memos.removedImages).toEqual({ memoId: "b", ids: ["i1"] });
    memos.undoRemoveImages();
    expect(inList(memos, "b")).toEqual({
      ...writtenAt("b", 2),
      images: [memoImage("i1"), memoImage("i2")],
    });
    await idle();
    expect(await getOutbox()).toEqual([]);
  });

  it("本当に外すときに、保存を待っている本文の編集も一緒に保存し、0.5秒たっても、もう一度は保存しない", async () => {
    const { memos, getMemo, SAVE_DELAY_MS, UNDO_OFFER_MS } = await loadWithImages();
    memos.removeImage("b", "i1");
    await advanceClock(UNDO_OFFER_MS - 1);
    memos.updateBody("b", "編集");
    await advanceClock(SAVE_DELAY_MS);
    const b = { ...editedAt("b", 2, "編集", NOW + UNDO_OFFER_MS), images: [memoImage("i2")] };
    expect(await getMemo("b")).toEqual(b);
    expect(browser.otherTabs.posted).toEqual([{ saved: ["b"], deleted: [] }]);
  });

  it("ないメモには、付けも外しもしない", async () => {
    const { memos, getOutbox } = await loadWithImages();
    expect(await memos.addImages("none", [attached("x")])).toBe(0);
    memos.removeImage("none", "i1");
    await idle();
    expect(await getOutbox()).toEqual([]);
  });
});

describe("外した画像を元に戻す", () => {
  const [I1, I2, I3] = ["i1", "i2", "i3"].map(memoImage);

  // 本文 body と画像 images のメモ b を、端末に送り終えた状態で置いて読み込む(a は画像1枚)
  async function loadWith(images = [I1, I2, I3], body = "本文") {
    const loaded = await load();
    await loaded.helpers.saveMemoSent({ ...writtenAt("a", 1), images: [memoImage("a1")] });
    await loaded.helpers.saveMemoSent({ ...writtenAt("b", 2, body), images });
    await loaded.memos.load();
    return loaded;
  }
  const imageIds = (memos: Memos, id = "b") => inList(memos, id)!.images.map((image) => image.id);

  it("続けて外した画像を、まとめて元の並びに戻す。端末にも書かず、送らず、ほかのタブにも知らせない", async () => {
    const { memos, getMemo, getOutbox, UNDO_OFFER_MS } = await loadWith();
    memos.removeImage("b", "i2");
    memos.removeImage("b", "i1");
    expect(imageIds(memos)).toEqual(["i3"]);
    expect(memos.removedImages).toEqual({ memoId: "b", ids: ["i2", "i1"] });
    memos.undoRemoveImages();
    expect(memos.removedImages).toBeNull();
    const before = { ...writtenAt("b", 2, "本文"), images: [I1, I2, I3] };
    expect(inList(memos, "b")).toEqual(before);
    await advanceClock(UNDO_OFFER_MS);
    expect(await getMemo("b")).toEqual(before);
    expect(await getOutbox()).toEqual([]);
    expect(browser.otherTabs.posted).toEqual([]);
  });

  it("続けて外したら、そこから数え直す。止めている間は過ぎず、やめたら初めから数える", async () => {
    const { memos, UNDO_OFFER_MS } = await loadWith();
    memos.removeImage("b", "i1");
    await advanceClock(UNDO_OFFER_MS - 1);
    memos.removeImage("b", "i2");
    await advanceClock(UNDO_OFFER_MS - 1);
    memos.holdRemovedImages();
    await advanceClock(UNDO_OFFER_MS);
    expect(memos.removedImages).not.toBeNull();
    memos.releaseRemovedImages();
    await advanceClock(UNDO_OFFER_MS - 1);
    expect(memos.removedImages).not.toBeNull();
    await advanceClock(1);
    expect(memos.removedImages).toBeNull();
  });

  it("ほかのメモの画像を外したら、前のメモの分はすぐ外し、後のメモの分だけを元に戻せる", async () => {
    const { memos, getMemo } = await loadWith();
    memos.removeImage("b", "i1");
    memos.removeImage("a", "a1");
    await idle();
    expect((await getMemo("b"))!.images).toEqual([I2, I3]);
    memos.undoRemoveImages();
    expect([imageIds(memos), imageIds(memos, "a")]).toEqual([["i2", "i3"], ["a1"]]);
  });

  it("元に戻せる間に付け足しても、元の並びに戻せる", async () => {
    const { memos } = await loadWith();
    memos.removeImage("b", "i2");
    const attaching = memos.addImages("b", [attached("x")]);
    // 端末に書き終えるまでは、外した画像も、付け足した画像も出さず、付け足した画像の場所だけを空けておく
    expect(imageIds(memos)).toEqual(["i1", "i3"]);
    expect(memos.hiddenImageCount("b")).toBe(1);
    await attaching;
    expect(imageIds(memos)).toEqual(["i1", "i3", expect.any(String)]);
    memos.undoRemoveImages();
    expect(imageIds(memos)).toEqual(["i1", "i2", "i3", expect.any(String)]);
  });

  it("外した分を除いて上限を数え、付け足して、戻すと上限を超えるようになったら、本当に外す", async () => {
    const full = Array.from({ length: MAX_IMAGES }, (_, i) => memoImage(`f${i}`));
    const { memos, getMemo } = await loadWith(full);
    memos.removeImage("b", "f0");
    memos.removeImage("b", "f1");
    expect(memos.imageCount("b")).toBe(MAX_IMAGES - 2);
    const attaching = memos.addImages("b", [attached("x"), attached("y"), attached("z")]);
    expect(memos.removedImages).toBeNull();
    expect(await attaching).toBe(1);
    await idle();
    expect((await getMemo("b"))!.images).toHaveLength(MAX_IMAGES);
    expect((await getMemo("b"))!.images.slice(0, MAX_IMAGES - 2)).toEqual(full.slice(2));
  });

  it("戻しても上限ちょうどなら、付け足した後も元に戻せる", async () => {
    const { memos } = await loadWith(
      Array.from({ length: MAX_IMAGES - 1 }, (_, i) => memoImage(`f${i}`)),
    );
    memos.removeImage("b", "f0");
    await memos.addImages("b", [attached("x")]);
    memos.undoRemoveImages();
    expect(imageIds(memos)).toHaveLength(MAX_IMAGES);
    expect(imageIds(memos)[0]).toBe("f0");
  });

  it("画面が裏に回ると、その場で本当に外す", async () => {
    const { memos, getMemo } = await loadWith();
    memos.removeImage("b", "i2");
    browser.setVisibility("hidden");
    await idle();
    expect((await getMemo("b"))!.images).toEqual([I1, I3]);
    expect(memos.removedImages).toBeNull();
  });

  it("画面を閉じる・読み込み直すときは、保存せずに隠したままにし、取り消しは終える(次に開いて受け取るまで送れず、その間にほかの端末で付いた画像を消すため)", async () => {
    const { memos, getMemo, getOutbox } = await loadWith();
    memos.removeImage("b", "i2");
    browser.dispatch("pagehide");
    browser.setVisibility("hidden");
    await idle();
    expect(memos.removedImages).toBeNull();
    expect(imageIds(memos)).toEqual(["i1", "i3"]);
    expect((await getMemo("b"))!.images).toEqual([I1, I2, I3]);
    expect(await getOutbox()).toEqual([]);
    // 閉じずに戻ってきたら(ブラウザの「戻る」等)、次に受け取った後に外す
    await memos.finishRemoval();
    await idle();
    expect((await getMemo("b"))!.images).toEqual([I1, I3]);
  });

  it("サインアウトの前(saveAllTabs)にも、その場で本当に外す", async () => {
    const { memos, getOutbox, helpers } = await loadWith();
    memos.removeImage("b", "i2");
    expect(await memos.saveAllTabs()).toEqual([]);
    expect(await getOutbox()).toEqual([helpers.entry("b", "patch")]);
  });

  it("メモをゴミ箱に入れたら、本当に外す。戻したメモに、外した画像は付いていない", async () => {
    const { memos, getMemo } = await loadWith();
    memos.removeImage("b", "i2");
    memos.moveToTrash("b");
    expect(memos.removedImages).toBeNull();
    memos.undoTrash();
    expect(imageIds(memos)).toEqual(["i1", "i3"]);
    await idle();
    expect((await getMemo("b"))!.images).toEqual([I1, I3]);
  });

  describe("その間に、ほかの端末・タブでメモが変わったとき", () => {
    const arrive = (memos: Memos, fields: Partial<Memo>) =>
      memos.applyOutsideChanges({
        saved: [{ ...writtenAt("b", 2, "本文"), images: [I1, I2, I3], ...fields }],
        deleted: [],
      });

    it("届いた本文・画像を出したまま、外した画像を隠し、元に戻すと、届いた並びに戻す", async () => {
      const { memos } = await loadWith();
      memos.removeImage("b", "i2");
      arrive(memos, { body: "届いた", images: [I3, I2, memoImage("new"), I1] });
      expect(inList(memos, "b")!.body).toBe("届いた");
      expect(imageIds(memos)).toEqual(["i3", "new", "i1"]);
      memos.undoRemoveImages();
      expect(imageIds(memos)).toEqual(["i3", "i2", "new", "i1"]);
    });

    it("時間が過ぎて外すときも、届いた画像は残す", async () => {
      const { memos, UNDO_OFFER_MS } = await loadWith();
      memos.removeImage("b", "i2");
      arrive(memos, { images: [I1, I2, I3, memoImage("new")] });
      await advanceClock(UNDO_OFFER_MS);
      expect(imageIds(memos)).toEqual(["i1", "i3", "new"]);
    });

    it("外した画像がほかでも外された・メモが完全に消されたら、取り消しの表示を消す(戻すものがないため)", async () => {
      const { memos } = await loadWith();
      memos.removeImage("b", "i2");
      memos.removeImage("b", "i3");
      arrive(memos, { images: [I1, I3] });
      // 残っている分だけを、元に戻せるものとして数える
      expect(memos.removedImages).toEqual({ memoId: "b", ids: ["i3"] });
      arrive(memos, { images: [I1] });
      expect(memos.removedImages).toBeNull();
      memos.removeImage("b", "i1");
      memos.applyOutsideChanges({ saved: [], deleted: ["b"] });
      expect(memos.removedImages).toBeNull();
    });

    it("ゴミ箱に入れられたら、本当に外す", async () => {
      const { memos } = await loadWith();
      memos.removeImage("b", "i2");
      arrive(memos, { trashedAt: NOW });
      expect(memos.removedImages).toBeNull();
      expect(memos.trashed[0].images).toEqual([I1, I3]);
    });

    it("中身がその画像だけのメモがゴミ箱に入れられたら、画像を付けたままにする(ゴミ箱から戻せるように)", async () => {
      const { memos } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      arrive(memos, { body: "", images: [I1], trashedAt: NOW });
      expect(memos.removedImages).toBeNull();
      expect(memos.trashed[0].images).toEqual([I1]);
    });
  });

  it("ほかのメモをゴミ箱に入れても、ほかの端末で消されても、元に戻せるまま", async () => {
    const { memos } = await loadWith();
    memos.removeImage("b", "i2");
    memos.moveToTrash("a");
    memos.applyOutsideChanges({ saved: [], deleted: ["a"] });
    expect(memos.removedImages).toEqual({ memoId: "b", ids: ["i2"] });
  });

  it("ほかの空のメモから離れても、そのメモはゴミ箱に入れない", async () => {
    const { memos } = await loadWith([], "");
    memos.removeImage("a", "a1");
    expect(memos.trashEmptied("b")).toBe(false);
    expect(ids(memos.list)).toEqual(["b", "a"]);
  });

  describe("本当に外す前に、読み込み直した・閉じたとき", () => {
    // 閉じて、読み込み直す(控えは、本物と同じく localStorage に残る)
    async function reloaded(images: MemoImage[], body: string, remove: (memos: Memos) => void) {
      const { memos } = await loadWith(images, body);
      remove(memos);
      browser.dispatch("pagehide");
      await idle();
      const kept = localStorage;
      vi.resetModules();
      const again = await load();
      vi.stubGlobal("localStorage", kept);
      await again.memos.load();
      return again;
    }

    it("外した画像を、続きから隠し、受け取り終えたら外して保存する。控えは、書き終えるまで残す", async () => {
      const { memos, getMemo } = await reloaded([I1, I2, I3], "本文", (memos) => {
        memos.removeImage("b", "i2");
        memos.removeImage("b", "i3");
      });
      expect(imageIds(memos)).toEqual(["i1"]);
      expect(memos.removedImages).toBeNull();
      memos.updateBody("b", "編集");
      memos.blurBody("b");
      browser.setVisibility("hidden");
      await idle();
      expect((await getMemo("b"))!.images).toEqual([I1, I2, I3]);
      await memos.finishRemoval();
      expect(localStorage.getItem("meep:removed-images")).not.toBeNull();
      await idle();
      expect((await getMemo("b"))!.images).toEqual([I1]);
      expect(localStorage.getItem("meep:removed-images")).toBeNull();
    });

    it("その間にほかの端末で付いた画像は残す", async () => {
      const { memos, getMemo } = await reloaded([I1, I2], "本文", (memos) =>
        memos.removeImage("b", "i2"),
      );
      memos.applyOutsideChanges({
        saved: [{ ...writtenAt("b", 2, "本文"), images: [I1, I2, I3] }],
        deleted: [],
      });
      await memos.finishRemoval();
      await idle();
      expect((await getMemo("b"))!.images).toEqual([I1, I3]);
    });

    it("受け取る前に、続けて外したら、ふだんと同じく、画面が裏に回ったときに合わせて外す", async () => {
      const { memos, getMemo } = await reloaded([I1, I2, I3], "本文", (memos) =>
        memos.removeImage("b", "i2"),
      );
      memos.removeImage("b", "i3");
      expect(memos.removedImages).toEqual({ memoId: "b", ids: ["i3"] });
      browser.setVisibility("hidden");
      await idle();
      expect((await getMemo("b"))!.images).toEqual([I1]);
    });

    it("元に戻していたら、外さない", async () => {
      const { memos } = await reloaded([I1, I2], "本文", (memos) => {
        memos.removeImage("b", "i2");
        memos.undoRemoveImages();
      });
      expect(imageIds(memos)).toEqual(["i1", "i2"]);
    });

    it("空になって入れたゴミ箱から戻した画像は、その後に本文を書いていても、外さない", async () => {
      const { memos } = await reloaded([I1], "", (memos) => {
        memos.removeImage("b", "i1");
        memos.trashEmptied("b");
        memos.undoTrash();
        memos.updateBody("b", "書き足した");
      });
      expect(imageIds(memos)).toEqual(["i1"]);
    });

    it("もう外れていた画像の控えなら、メモを書き直さない(ほかの端末で外された等)", async () => {
      const { memos, getOutbox } = await reloaded([I1], "本文", () =>
        localStorage.setItem("meep:removed-images", JSON.stringify({ memoId: "b", ids: ["i2"] })),
      );
      await memos.finishRemoval();
      await idle();
      expect(inList(memos, "b")!.updatedAt).toBe(2);
      expect(await getOutbox()).toEqual([]);
    });

    it.each([
      ["端末の本文も空なら、付けたままにする", "", ["i1"]],
      ["端末の本文があれば、受け取り終えたら外す", "本文", []],
    ])("長すぎて保存しない本文が残っているメモは、%s", async (_, body, left) => {
      const { memos, getMemo } = await reloaded([I1], body, (memos) => {
        memos.removeImage("b", "i1");
        memos.updateBody("b", "x".repeat(MAX_BODY_LENGTH + 1));
      });
      await memos.finishRemoval();
      await idle();
      expect((await getMemo("b"))!.images.map(({ id }) => id)).toEqual(left);
      expect(imageIds(memos)).toEqual(left);
    });

    it("中身がその画像だけのメモには、付けたままにする", async () => {
      const { memos } = await reloaded([I1], "", (memos) => memos.removeImage("b", "i1"));
      expect(imageIds(memos)).toEqual(["i1"]);
    });

    it("もうないメモなら、何もしない", async () => {
      const { memos } = await reloaded([I1, I2], "本文", (memos) => {
        memos.removeImage("b", "i2");
        localStorage.setItem(
          "meep:removed-images",
          localStorage.getItem("meep:removed-images")!.replace('"b"', '"none"'),
        );
      });
      expect(imageIds(memos)).toEqual(["i1", "i2"]);
    });
  });

  it.each([
    ["画面が裏に回って", () => browser.setVisibility("hidden")],
    ["ゴミ箱に入れて", (memos: Memos) => memos.moveToTrash("b")],
  ])("%s外したときは、控えを、端末に書き終えるまで残し、書き終えたら消す", async (_, commit) => {
    const { memos } = await loadWith();
    memos.removeImage("b", "i2");
    commit(memos);
    expect(localStorage.getItem("meep:removed-images")).not.toBeNull();
    await idle();
    expect(localStorage.getItem("meep:removed-images")).toBeNull();
  });

  it("先に始めた本文の保存が終わっても、画像を書き終えるまで、控えを残す", async () => {
    const { memos, SAVE_DELAY_MS } = await loadWith();
    const kept: boolean[] = [];
    vi.spyOn(browser.otherTabs.posted, "push").mockImplementation(() => {
      kept.push(localStorage.getItem("meep:removed-images") !== null);
      return kept.length;
    });
    memos.updateBody("b", "編集");
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    memos.removeImage("b", "i2");
    browser.setVisibility("hidden");
    await idle();
    expect(kept).toEqual([true, true]);
    expect(localStorage.getItem("meep:removed-images")).toBeNull();
  });

  it("端末に書けなかった画像を外していたら、書けなかったと分かったときに、取り消しの表示を消す", async () => {
    const { memos, helpers } = await load();
    silenceErrors();
    helpers.failImageWrites("x");
    const { id } = memos.add("本文", null, [attached("x"), attached("y")]);
    memos.removeImage(id, "x");
    await idle();
    expect(memos.removedImages).toBeNull();
    expect(imageIds(memos, id)).toEqual(["y"]);
  });

  it("取り消しの表示の変化が、画面に伝わる", async () => {
    const { memos, watch, flushSync, UNDO_OFFER_MS } = await loadWith();
    const seen = watch(() => `${memos.removedImages?.ids.length ?? 0},${imageIds(memos).length}`);
    memos.removeImage("b", "i2");
    flushSync();
    memos.undoRemoveImages();
    flushSync();
    memos.removeImage("b", "i1");
    flushSync();
    // 続けて外した
    memos.removeImage("b", "i3");
    flushSync();
    await advanceClock(UNDO_OFFER_MS);
    flushSync();
    expect(seen).toEqual(["0,3", "1,2", "0,3", "1,2", "2,1", "0,1"]);
  });

  it("ほかのメモの変更が届いても、取り消しの表示は変わらない(知らせを出し直さないように)", async () => {
    const { memos, watch, flushSync } = await loadWith();
    memos.removeImage("b", "i1");
    const seen = watch(() => memos.removedImages);
    memos.applyOutsideChanges({ saved: [writtenAt("a", 1, "届いた")], deleted: [] });
    flushSync();
    expect(seen).toHaveLength(1);
  });

  it("中身がその画像だけのメモでも、取り消しの時間が過ぎたことが、画面に伝わる", async () => {
    const { memos, watch, flushSync, UNDO_OFFER_MS } = await loadWith([I1], "");
    const seen = watch(() => memos.removedImages !== null);
    memos.removeImage("b", "i1");
    flushSync();
    await advanceClock(UNDO_OFFER_MS);
    flushSync();
    expect(seen).toEqual([false, true, false]);
  });

  describe("中身がその画像だけのメモ", () => {
    it("取り消しの時間が過ぎても、画面を閉じても、保存されたメモからは外さない(戻せない形で失わないように)", async () => {
      const { memos, getMemo, getOutbox, UNDO_OFFER_MS } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      await advanceClock(UNDO_OFFER_MS);
      browser.dispatch("pagehide");
      await idle();
      expect(memos.removedImages).toBeNull();
      // 取り消しを出し終えた後は、戻さない
      memos.undoRemoveImages();
      expect(imageIds(memos)).toEqual([]);
      expect((await getMemo("b"))!.images).toEqual([I1]);
      expect(await getOutbox()).toEqual([]);
    });

    it.each([
      ["取り消しを出している間", false],
      ["取り消しの時間が過ぎた後", true],
    ])(
      "空のまま離れたら(%s)、画像ごとゴミ箱に入れ、取り消しを出す。「元に戻す」は選ばない",
      async (_, expired) => {
        const { memos, getMemo, UNDO_OFFER_MS } = await loadWith([I1], "");
        const wait = expired ? UNDO_OFFER_MS : 0;
        memos.removeImage("b", "i1");
        await advanceClock(wait);
        expect(memos.trashEmptied("b")).toBe(true);
        expect(memos.removedImages).toBeNull();
        expect([memos.justTrashed, memos.undoTakesFocus]).toEqual(["b", false]);
        expect(ids(memos.list)).toEqual(["a"]);
        await idle();
        expect(await getMemo("b")).toMatchObject({ images: [I1], trashedAt: NOW + wait });
        memos.undoTrash();
        expect(imageIds(memos)).toEqual(["i1"]);
      },
    );

    it("自分でゴミ箱に入れても、画像は付いたまま", async () => {
      const { memos } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      memos.moveToTrash("b");
      expect(memos.trashed[0].images).toEqual([I1]);
    });

    it("空のまま離れてゴミ箱に入れた後に、ほかのメモを自分でゴミ箱に入れたら、「元に戻す」を選ぶ", async () => {
      const { memos } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      memos.trashEmptied("b");
      expect(memos.undoTakesFocus).toBe(false);
      memos.moveToTrash("a");
      expect(memos.undoTakesFocus).toBe(true);
    });

    it("長すぎて保存されない本文を書いていても、空とみなして外さない(端末には、空の本文が残るため)。短くしたら外す", async () => {
      const { memos, getMemo, UNDO_OFFER_MS } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      memos.updateBody("b", "x".repeat(MAX_BODY_LENGTH + 1));
      await advanceClock(UNDO_OFFER_MS);
      expect(await getMemo("b")).toMatchObject({ body: "", images: [I1] });
      memos.updateBody("b", "短い");
      memos.blurBody("b");
      await idle();
      expect(await getMemo("b")).toMatchObject({ body: "短い", images: [] });
    });

    it("長すぎる本文を書いたままゴミ箱に入れたら、画像を付けたままにする", async () => {
      const { memos, getMemo } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      memos.updateBody("b", "x".repeat(MAX_BODY_LENGTH + 1));
      memos.moveToTrash("b");
      await idle();
      expect(await getMemo("b")).toMatchObject({ body: "", images: [I1], trashedAt: NOW });
    });

    it("時間が過ぎた後に付けた画像を端末に書けなければ、外さずに隠したままにする", async () => {
      const { memos, getMemo, helpers, UNDO_OFFER_MS } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      await advanceClock(UNDO_OFFER_MS);
      silenceErrors();
      helpers.failImageWrites("x");
      memos.addImages("b", [attached("x")]);
      await idle();
      expect((await getMemo("b"))!.images).toEqual([I1]);
      expect(memos.trashEmptied("b")).toBe(true);
    });

    it.each([
      ["画像が届いたら", { images: [I1, I2] }],
      [
        "本文が届いたら(本文の欄を選んでいて、まだ出していなくても)",
        { body: "届いた", images: [I1] },
      ],
    ])("時間が過ぎた後に、ほかから%s、そこで本当に外す", async (_, fields) => {
      const { memos, getMemo, UNDO_OFFER_MS } = await loadWith([I1], "");
      memos.focusBody("b");
      memos.removeImage("b", "i1");
      await advanceClock(UNDO_OFFER_MS);
      memos.applyOutsideChanges({
        saved: [{ ...writtenAt("b", 2, ""), ...fields }],
        deleted: [],
      });
      await idle();
      expect((await getMemo("b"))!.images).not.toContainEqual(I1);
    });

    const N = (n: number) => Array.from({ length: n }, (_, i) => memoImage(`f${i}`));
    it.each([
      ["その間に画面が裏に回っても", 1, () => browser.setVisibility("hidden")],
      ["その間に取り消しの時間が過ぎても", 1, (_: Memos, ms: number) => vi.advanceTimersByTime(ms)],
      ["その間にほかのメモの画像を外しても", 1, (memos: Memos) => memos.removeImage("a", "a1")],
      ["戻すと上限を超えていても", MAX_IMAGES, () => {}],
    ])(
      "代わりに付けた画像を端末に書けなければ、%s、外した画像を失わない",
      async (_, count, meanwhile) => {
        const { memos, getMemo, helpers, UNDO_OFFER_MS } = await loadWith(N(count), "");
        for (const { id } of N(count)) memos.removeImage("b", id);
        silenceErrors();
        helpers.failImageWrites("x");
        memos.addImages("b", [attached("x")]);
        meanwhile(memos, UNDO_OFFER_MS);
        await idle();
        expect((await getMemo("b"))!.images).toEqual(N(count));
      },
    );

    it.each([
      ["", false],
      ["(1枚を端末に書けなくても、書けなかった画像を指さない)", true],
    ])(
      "上限の枚数を外して付け直したら、書き終えるまでも、上限を超えて保存しない%s",
      async (_, fails) => {
        const { memos, getMemo, helpers } = await loadWith(N(MAX_IMAGES), "");
        for (const { id } of N(MAX_IMAGES)) memos.removeImage("b", id);
        const saved: number[] = [];
        if (fails) {
          silenceErrors();
          helpers.failImageWrites("x");
        }
        watchMemoWrites("b", ({ images }) => saved.push(images.length));
        memos.addImages("b", fails ? [attached("x"), attached("y")] : [attached("x")]);
        expect(memos.removedImages).toBeNull();
        await idle();
        expect(saved.length).toBeGreaterThan(0);
        expect(Math.max(...saved)).toBe(1);
        expect((await getMemo("b"))!.images).toEqual(inList(memos, "b")!.images);
        expect(imageIds(memos)).toHaveLength(1);
      },
    );

    it("付け直した画像の1枚を端末に書けず、メモを書き直す前に、ほかのメモの画像を外しても、上限を超えて保存しない", async () => {
      const { memos, helpers } = await loadWith(N(MAX_IMAGES), "");
      for (const { id } of N(MAX_IMAGES)) memos.removeImage("b", id);
      silenceErrors();
      helpers.failImageWrites("x");
      const saved: number[] = [];
      watchMemoWrites("b", ({ images }) => saved.push(images.length));
      memos.addImages("b", [attached("x"), attached("y")]);
      memos.removeImage("a", "a1");
      await idle();
      expect(saved.length).toBeGreaterThan(0);
      expect(Math.max(...saved)).toBe(1);
    });

    it("代わりに付けた画像を書いている間に、ほかのメモの画像を外しても、その取り消しは出したまま", async () => {
      const { memos, getMemo } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      memos.addImages("b", [attached("x")]);
      memos.removeImage("a", "a1");
      await idle();
      expect(memos.removedImages).toEqual({ memoId: "a", ids: ["a1"] });
      expect((await getMemo("a"))!.images).toEqual([memoImage("a1")]);
    });

    it("画面が裏に回った後、代わりの画像を書き終える前に元に戻してまた外しても、その取り消しは出したまま", async () => {
      const { memos } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      memos.addImages("b", [attached("x")]);
      browser.setVisibility("hidden");
      memos.undoRemoveImages();
      memos.removeImage("b", "i1");
      await idle();
      expect(memos.removedImages).toEqual({ memoId: "b", ids: ["i1"] });
    });

    it("取り消しの時間が過ぎた後に、付けた画像を外したら、その画像だけを元に戻せる。前に外した画像は、そこで本当に外す", async () => {
      const { memos, getMemo, UNDO_OFFER_MS } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      await advanceClock(UNDO_OFFER_MS);
      await memos.addImages("b", [attached("x")]);
      const [x] = imageIds(memos);
      memos.removeImage("b", x);
      expect(memos.removedImages).toEqual({ memoId: "b", ids: [x] });
      memos.undoRemoveImages();
      expect(imageIds(memos)).toEqual([x]);
      await idle();
      expect((await getMemo("b"))!.images.map(({ id }) => id)).toEqual([x]);
    });

    it("上限の枚数を外して付け直し、それも外して離れたら、付け直した画像ごとゴミ箱に入れる(前の分は、もう端末にないため)", async () => {
      const { memos, getMemo } = await loadWith(N(MAX_IMAGES), "");
      for (const { id } of N(MAX_IMAGES)) memos.removeImage("b", id);
      await memos.addImages("b", [attached("x"), attached("y")]);
      const added = imageIds(memos);
      for (const id of added) memos.removeImage("b", id);
      await idle();
      expect(memos.trashEmptied("b")).toBe(true);
      await idle();
      expect(memos.trashed[0].images.map(({ id }) => id)).toEqual(added);
      expect((await getMemo("b"))!.images).toEqual(memos.trashed[0].images);
    });

    it("上限の枚数を外して付け直し、書き終える前にゴミ箱に入れても、上限を超えない", async () => {
      const { memos, getMemo } = await loadWith(N(MAX_IMAGES), "");
      for (const { id } of N(MAX_IMAGES)) memos.removeImage("b", id);
      memos.addImages("b", [attached("x")]);
      memos.moveToTrash("b");
      await idle();
      expect(memos.trashed[0].images).toHaveLength(1);
      expect((await getMemo("b"))!.images).toEqual(memos.trashed[0].images);
    });

    it("取り消しの時間が過ぎた後に、ほかでその画像も外されたら、ゴミ箱に入れない(戻す中身がないため)", async () => {
      const { memos, UNDO_OFFER_MS } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      await advanceClock(UNDO_OFFER_MS);
      memos.applyOutsideChanges({ saved: [writtenAt("b", 2, "")], deleted: [] });
      expect(memos.trashEmptied("b")).toBe(false);
    });

    it("外した後に、ほかで本文を消されて、その画像だけが中身になったら、画像をまた出す(選んでいない空のカードを残さないように)", async () => {
      const { memos, UNDO_OFFER_MS } = await loadWith([I1]);
      memos.removeImage("b", "i1");
      memos.applyOutsideChanges({
        saved: [{ ...writtenAt("b", 2, ""), images: [I1] }],
        deleted: [],
      });
      expect(imageIds(memos)).toEqual(["i1"]);
      expect(memos.removedImages).toBeNull();
      await advanceClock(UNDO_OFFER_MS);
      expect(imageIds(memos)).toEqual(["i1"]);
    });

    it("空のまま隠している間に、ほかから変わりのない知らせが届いても、隠したまま", async () => {
      const { memos } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      memos.applyOutsideChanges({
        saved: [{ ...writtenAt("b", 2, ""), images: [I1] }],
        deleted: [],
      });
      expect(imageIds(memos)).toEqual([]);
    });

    it("時間が過ぎた後に、本文を書いても、消して離れたら、画像ごとゴミ箱に入れる(戻せない形で失わないように)", async () => {
      const { memos, getMemo, UNDO_OFFER_MS } = await loadWith([I1], "");
      memos.focusBody("b");
      memos.removeImage("b", "i1");
      await advanceClock(UNDO_OFFER_MS);
      memos.updateBody("b", "a");
      await idle();
      memos.updateBody("b", "");
      memos.blurBody("b");
      await idle();
      expect(memos.trashEmptied("b")).toBe(true);
      await idle();
      expect(await getMemo("b")).toMatchObject({ body: "", images: [I1] });
    });

    it("時間が過ぎた後に、本文を書いて欄から離れたら、そこで本当に外す", async () => {
      const { memos, getMemo, UNDO_OFFER_MS } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      memos.updateBody("b", " ");
      await advanceClock(UNDO_OFFER_MS);
      expect((await getMemo("b"))!.images).toEqual([I1]);
      memos.updateBody("b", "書いた");
      memos.blurBody("b");
      await idle();
      expect(await getMemo("b")).toMatchObject({ body: "書いた", images: [] });
    });

    it("元に戻せる間に本文を書いても、時間が過ぎるまでは元に戻せる", async () => {
      const { memos } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      memos.updateBody("b", "書いた");
      memos.undoRemoveImages();
      expect(imageIds(memos)).toEqual(["i1"]);
    });

    it("時間が過ぎた後に、画像を付けたら、そこで本当に外す", async () => {
      const { memos, getMemo, UNDO_OFFER_MS } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      await advanceClock(UNDO_OFFER_MS);
      memos.addImages("b", [attached("x")]);
      await idle();
      expect((await getMemo("b"))!.images).toEqual(inList(memos, "b")!.images);
      expect(imageIds(memos)).toHaveLength(1);
    });

    it("時間が過ぎた後に、ほかのメモに画像を付けても、外した画像は隠したまま", async () => {
      const { memos, UNDO_OFFER_MS } = await loadWith([I1], "");
      memos.removeImage("b", "i1");
      await advanceClock(UNDO_OFFER_MS);
      memos.addImages("a", [attached("x")]);
      expect(imageIds(memos)).toEqual([]);
    });

    it("本文の欄を選んでいる間に届いた本文があれば(まだ出していない)、空とはみなさず、外す", async () => {
      const { memos, getMemo, UNDO_OFFER_MS } = await loadWith([I1], "");
      memos.focusBody("b");
      memos.removeImage("b", "i1");
      memos.applyOutsideChanges({
        saved: [{ ...writtenAt("b", 2, "届いた"), images: [I1] }],
        deleted: [],
      });
      await advanceClock(UNDO_OFFER_MS);
      expect((await getMemo("b"))!.images).toEqual([]);
    });
  });
});

describe("カテゴリ", () => {
  it("カテゴリを渡して書くと、そのカテゴリに入れて保存する", async () => {
    const { memos, getMemo } = await load();
    const added = memos.add("本文", "c1");
    expect(added.categoryId).toBe("c1");
    await idle();
    expect(await getMemo(added.id)).toEqual(added);
  });

  it("カテゴリのメモをまとめてゴミ箱に入れ、すぐ保存する。入っているカテゴリは変えず、取り消しは出さない", async () => {
    const { memos, getMemo, getOutbox, helpers } = await load();
    await helpers.saveMemoSent(memo("a", "a", { categoryId: "c1" }));
    await helpers.saveMemoSent(memo("b", "b", { categoryId: "c2" }));
    await helpers.saveMemoSent(memo("c", "c", { categoryId: "c1" }));
    await memos.load();

    memos.trashMemosIn("c1", CATEGORIES);
    expect(ids(memos.list)).toEqual(["b"]);
    expect(memos.justTrashed).toBeNull();
    await idle();
    expect(await getMemo("a")).toEqual(memo("a", "a", { categoryId: "c1", trashedAt: NOW }));
    expect(await getMemo("c")).toEqual(memo("c", "c", { categoryId: "c1", trashedAt: NOW }));
    expect(await getOutbox()).toEqual([helpers.entry("a", "patch"), helpers.entry("c", "patch")]);
  });

  it("まとめてゴミ箱に入れるとき、もうゴミ箱にあるメモは触らない(入れた時刻を変えない)", async () => {
    const { memos, getOutbox, helpers } = await load();
    await helpers.saveMemoSent(memo("a", "a", { categoryId: "c1", trashedAt: 5 }));
    await memos.load();

    memos.trashMemosIn("c1", CATEGORIES);
    await idle();
    expect(memos.trashed).toEqual([memo("a", "a", { categoryId: "c1", trashedAt: 5 })]);
    expect(await getOutbox()).toEqual([]);
  });

  it("直前にゴミ箱に入れたメモがそのカテゴリのものなら、まとめて入れたときに取り消しの表示を消す(押すと未分類に戻り、分かりにくいため)", async () => {
    const { memos, helpers } = await load();
    await helpers.saveMemoSent(memo("a", "a", { categoryId: "c1" }));
    await helpers.saveMemoSent(memo("b", "b", { categoryId: "c1" }));
    await memos.load();

    memos.moveToTrash("a");
    expect(memos.justTrashed).toBe("a");
    memos.trashMemosIn("c1", CATEGORIES);
    expect(memos.justTrashed).toBeNull();
  });

  it("直前にゴミ箱に入れたメモがほかのカテゴリ・未分類のものなら、取り消しの表示はそのまま", async () => {
    const { memos, helpers } = await load();
    await helpers.saveMemoSent(memo("a", "a", { categoryId: "c2" }));
    await helpers.saveMemoSent(memo("b", "b"));
    await helpers.saveMemoSent(memo("c", "c", { categoryId: "c1" }));
    await memos.load();

    for (const id of ["a", "b"]) {
      memos.moveToTrash(id);
      memos.trashMemosIn("c1", CATEGORIES);
      expect(memos.justTrashed).toBe(id);
    }
  });

  it("まとめてゴミ箱に入れるとき、保存を待っている編集も一緒に保存し、0.5秒たっても、もう一度は保存しない", async () => {
    const { memos, getMemo, helpers, SAVE_DELAY_MS } = await load();
    await helpers.saveMemoSent(memo("a", "a", { categoryId: "c1" }));
    await memos.load();

    memos.updateBody("a", "編集");
    memos.trashMemosIn("c1", CATEGORIES);
    await advanceClock(SAVE_DELAY_MS);
    expect(await getMemo("a")).toEqual(
      memo("a", "編集", { categoryId: "c1", updatedAt: NOW, trashedAt: NOW }),
    );
    expect(browser.otherTabs.posted).toEqual([{ saved: ["a"], deleted: [] }]);
  });
});

describe("編集", () => {
  it("一覧にはすぐ出し、端末への保存は入力が0.5秒止まってから1回だけ行う", async () => {
    const { memos, getMemo, getOutbox, helpers } = await loadThree();
    memos.updateBody("a", "1回目");
    expect(inList(memos, "a")).toEqual(editedAt("a", 1, "1回目"));

    // 偽の時計は、進めた分だけ今の時刻(Date.now)も進む
    await advanceClock(300);
    memos.updateBody("a", "2回目");
    await advanceClock(499);
    expect(await getMemo("a")).toEqual(writtenAt("a", 1));
    expect(browser.otherTabs.posted).toEqual([]);

    await advanceClock(1);
    const saved = editedAt("a", 1, "2回目", NOW + 300);
    expect(await getMemo("a")).toEqual(saved);
    expect(await getOutbox()).toEqual([helpers.entry("a", "patch")]);
    expect(browser.otherTabs.posted).toEqual([{ saved: ["a"], deleted: [] }]);
  });

  it("別々のメモを続けて編集しても、それぞれ保存する", async () => {
    const { memos, getMemo, SAVE_DELAY_MS } = await loadThree();
    memos.updateBody("a", "aの編集");
    await advanceClock(100);
    memos.updateBody("b", "bの編集");

    await advanceClock(SAVE_DELAY_MS);
    expect((await getMemo("a"))?.body).toBe("aの編集");
    expect((await getMemo("b"))?.body).toBe("bの編集");
  });
});

describe("本文が長すぎるとき(サーバが受け付けないため、保存しない)", () => {
  const tooLong = "あ".repeat(MAX_BODY_LENGTH + 1);

  it("一覧には打った本文を出すが、端末には保存せず、送信待ちにも積まず、ほかのタブにも知らせない", async () => {
    const { memos, getMemo, getOutbox, SAVE_DELAY_MS } = await loadThree();
    memos.updateBody("a", tooLong);
    expect(inList(memos, "a")?.body).toBe(tooLong);

    await advanceClock(SAVE_DELAY_MS);
    expect(await getMemo("a")).toEqual(writtenAt("a", 1));
    expect(await getOutbox()).toEqual([]);
    expect(browser.otherTabs.posted).toEqual([]);
  });

  it("長くなる前に待っていた保存は、長くなる前の本文で済ませる", async () => {
    const { memos, getMemo, SAVE_DELAY_MS } = await loadThree();
    memos.updateBody("a", "短い編集");
    memos.updateBody("a", tooLong);

    await advanceClock(SAVE_DELAY_MS);
    expect((await getMemo("a"))?.body).toBe("短い編集");
    expect(inList(memos, "a")?.body).toBe(tooLong);
  });

  it("長くなる前に待っていた保存の間に受け取っても、長くなる前の本文で保存し、ゴミ箱に入れるときもその本文に戻す(まだ保存していない手元の編集のため)", async () => {
    const { memos, getMemo, SAVE_DELAY_MS } = await loadThree();
    memos.updateBody("a", "短い編集");
    memos.updateBody("a", tooLong);
    memos.applyOutsideChanges({ saved: [writtenAt("a", 1, "ほかの端末の内容")], deleted: [] });

    await advanceClock(SAVE_DELAY_MS);
    expect((await getMemo("a"))?.body).toBe("短い編集");
    memos.moveToTrash("a");
    await idle();
    expect(memos.trashed.map(({ body }) => body)).toEqual(["短い編集"]);
  });

  it("長くなる前の保存を書き込んでいる間に、それより前に始まった受け取りが届いても、ゴミ箱に入れるときは書き込んだ本文に戻す", async () => {
    const { memos, getMemo, SAVE_DELAY_MS } = await loadThree();
    memos.updateBody("a", "短い編集");
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    memos.updateBody("a", tooLong);
    memos.applyOutsideChanges({ saved: [writtenAt("a", 1, "前の内容")], deleted: [] });

    await idle();
    memos.moveToTrash("a");
    await idle();
    expect(memos.trashed.map(({ body }) => body)).toEqual(["短い編集"]);
    expect((await getMemo("a"))?.body).toBe("短い編集");
  });

  it("短くしたら、ふつうに保存する", async () => {
    const { memos, getMemo, SAVE_DELAY_MS } = await loadThree();
    memos.updateBody("a", tooLong);
    memos.updateBody("a", "縮めた");

    await advanceClock(SAVE_DELAY_MS);
    expect((await getMemo("a"))?.body).toBe("縮めた");
  });

  it("画像を付け足しても、本文は長くなる前のもので保存する(長いまま打ち続けても)", async () => {
    const { memos, getMemo } = await loadThree();
    memos.updateBody("a", tooLong);
    memos.updateBody("a", tooLong + "い");
    memos.addImages("a", [attached("x")]);

    await idle();
    expect((await getMemo("a"))?.body).toBe("a");
    expect((await getMemo("a"))?.images).toHaveLength(1);
    expect(inList(memos, "a")?.body).toBe(tooLong + "い");
  });

  it("ゴミ箱に入れたら、打った本文は捨て、長くなる前の本文に戻して保存する", async () => {
    const { memos, getMemo, SAVE_DELAY_MS } = await loadThree();
    memos.updateBody("a", tooLong);
    memos.moveToTrash("a");

    await idle();
    expect((await getMemo("a"))?.body).toBe("a");
    expect(memos.trashed.map(({ body }) => body)).toEqual(["a"]);

    // もう長すぎる本文を持っていないため、ほかの端末の変更は、ふつうに出す
    memos.applyOutsideChanges({
      saved: [{ ...writtenAt("a", 1, "ほかの端末の内容"), trashedAt: 9 }],
      deleted: [],
    });
    expect(memos.trashed.map(({ body }) => body)).toEqual(["ほかの端末の内容"]);

    // 戻して直しても、捨てた本文は出てこない
    memos.restore("a");
    memos.updateBody("a", "戻して直した");
    await advanceClock(SAVE_DELAY_MS);
    expect((await getMemo("a"))?.body).toBe("戻して直した");
  });

  it("ほかの端末・タブの変更では、打った本文を上書きしない(入力中と同じ)", async () => {
    const { memos } = await loadThree();
    memos.updateBody("a", tooLong);
    memos.applyOutsideChanges({ saved: [writtenAt("a", 1, "ほかの端末の内容")], deleted: [] });
    expect(inList(memos, "a")?.body).toBe(tooLong);
  });

  it("本文のほかは受け取った変更を出し、ゴミ箱に入れるときは、受け取った本文に戻す", async () => {
    const { memos, getMemo, helpers } = await loadThree();
    memos.updateBody("a", tooLong);
    const changed = {
      ...writtenAt("a", 1, "ほかの端末の内容"),
      categoryId: "c1",
      images: [memoImage("i1")],
    };
    await helpers.saveMemoSent(changed);
    memos.applyOutsideChanges({ saved: [changed], deleted: [] });
    expect(inList(memos, "a")).toEqual({ ...changed, body: tooLong });

    memos.moveToTrash("a");
    await idle();
    expect(await getMemo("a")).toEqual({ ...changed, trashedAt: NOW });
  });

  it("完全に削除したら、一覧から外し、もう本文を持たない(端末から消せず、ほかで戻されたら、その後の変更もふつうに出す)", async () => {
    const { memos, helpers } = await loadThree();
    silenceErrors();
    memos.updateBody("a", tooLong);
    helpers.failNextWrite();
    memos.deleteForever("a");
    expect(inList(memos, "a")).toBeUndefined();
    await idle();

    memos.applyOutsideChanges({ saved: [writtenAt("a", 1, "また届いた")], deleted: [] });
    memos.applyOutsideChanges({ saved: [writtenAt("a", 1, "その後の変更")], deleted: [] });
    expect(inList(memos, "a")?.body).toBe("その後の変更");
  });
});

describe("相手がないとき", () => {
  it.each([
    ["一覧にないメモを編集する", (memos: Memos) => memos.updateBody("unknown", "本文")],
    ["一覧にないメモをゴミ箱に入れる", (memos: Memos) => memos.moveToTrash("unknown")],
    ["一覧にないメモを戻す", (memos: Memos) => memos.restore("unknown")],
    ["ゴミ箱にないメモを戻す", (memos: Memos) => memos.restore("b")],
    ["一覧にないメモを完全に削除する", (memos: Memos) => memos.deleteForever("unknown")],
    ["ゴミ箱に入れていないのに取り消す", (memos: Memos) => memos.undoTrash()],
    [
      "このタブにないメモの削除を受け取る",
      (memos: Memos) => memos.applyOutsideChanges({ saved: [], deleted: ["unknown"] }),
    ],
  ])("%s と、何もしない", async (_, act) => {
    const { memos, getOutbox, UNDO_OFFER_MS } = await loadThree();
    act(memos);
    await advanceClock(UNDO_OFFER_MS);
    expect(memos.list).toEqual([writtenAt("c", 3), writtenAt("b", 2), writtenAt("a", 1)]);
    expect(memos.trashed).toEqual([]);
    expect(memos.justTrashed).toBeNull();
    expect(await getOutbox()).toEqual([]);
    expect(browser.otherTabs.posted).toEqual([]);
  });
});

describe("ゴミ箱に入れる", () => {
  it("全てのメモから外してゴミ箱に移し、すぐ保存して送信待ちに積み、ほかのタブに知らせる(直した時刻は変えない)", async () => {
    const { memos, getMemo, getOutbox, helpers } = await loadThree();
    memos.moveToTrash("b");
    const trashed = { ...writtenAt("b", 2), trashedAt: NOW };
    expect(ids(memos.list)).toEqual(["c", "a"]);
    expect(memos.trashed).toEqual([trashed]);

    await idle();
    expect(await getMemo("b")).toEqual(trashed);
    expect(await getOutbox()).toEqual([helpers.entry("b", "patch")]);
    expect(browser.otherTabs.posted).toEqual([{ saved: ["b"], deleted: [] }]);
  });

  it("ゴミ箱は、入れた時刻の新しい順に並べる", async () => {
    const { memos } = await loadThree();
    memos.moveToTrash("c");
    await advanceClock(1000);
    memos.moveToTrash("a");
    expect(ids(memos.trashed)).toEqual(["a", "c"]);
  });

  it("保存を待っている編集も一緒に保存し、0.5秒たっても、もう一度は保存しない", async () => {
    const { memos, getMemo, SAVE_DELAY_MS } = await loadThree();
    memos.updateBody("b", "編集");
    memos.moveToTrash("b");
    await advanceClock(SAVE_DELAY_MS);
    const trashed = { ...editedAt("b", 2, "編集"), trashedAt: NOW };
    expect(await getMemo("b")).toEqual(trashed);
    expect(browser.otherTabs.posted).toEqual([{ saved: ["b"], deleted: [] }]);
  });

  it("取り消しを5秒だけ出す。ゴミ箱の中身は、その後も変えない", async () => {
    const { memos, UNDO_OFFER_MS } = await loadThree();
    memos.moveToTrash("b");
    expect(memos.justTrashed).toBe("b");
    await advanceClock(UNDO_OFFER_MS - 1);
    expect(memos.justTrashed).toBe("b");
    await advanceClock(1);
    expect(memos.justTrashed).toBeNull();
    expect(ids(memos.trashed)).toEqual(["b"]);
  });

  it("止めている間は、取り消しを消さない。止めるのをやめたら、そこから5秒出す", async () => {
    const { memos, UNDO_OFFER_MS } = await loadThree();
    memos.moveToTrash("b");
    await advanceClock(4000);
    memos.holdUndo();
    await advanceClock(60_000);
    expect(memos.justTrashed).toBe("b");
    memos.releaseUndo();
    await advanceClock(UNDO_OFFER_MS - 1);
    expect(memos.justTrashed).toBe("b");
    await advanceClock(1);
    expect(memos.justTrashed).toBeNull();
  });

  it("続けて入れたら、取り消しは後のものに替わり、そこから5秒出す。前のものはゴミ箱に残る", async () => {
    const { memos, UNDO_OFFER_MS } = await loadThree();
    memos.moveToTrash("b");
    await advanceClock(1000);
    memos.moveToTrash("c");
    expect(memos.justTrashed).toBe("c");

    await advanceClock(UNDO_OFFER_MS - 1);
    expect(memos.justTrashed).toBe("c");
    await advanceClock(1);
    expect(memos.justTrashed).toBeNull();
    expect(ids(memos.trashed)).toEqual(["c", "b"]);
  });

  it("ゴミ箱の中のメモをもう一度入れても、何もしない(入れた時刻を変えない)", async () => {
    const { memos, getOutbox, helpers } = await loadThree();
    memos.moveToTrash("b");
    await advanceClock(1000);
    memos.moveToTrash("b");
    expect(memos.trashed).toEqual([{ ...writtenAt("b", 2), trashedAt: NOW }]);
    await idle();
    expect(await getOutbox()).toEqual([helpers.entry("b", "patch")]);
  });
});

describe("ゴミ箱から戻す", () => {
  it("書いた時刻の位置に戻し、すぐ保存して送信待ちに積み、ほかのタブに知らせる", async () => {
    const { memos, getMemo, getOutbox, helpers } = await loadThree();
    memos.moveToTrash("b");
    await idle();
    browser.otherTabs.posted.length = 0;

    memos.restore("b");
    expect(ids(memos.list)).toEqual(["c", "b", "a"]);
    expect(memos.trashed).toEqual([]);
    await idle();
    expect(await getMemo("b")).toEqual(writtenAt("b", 2));
    expect(await getOutbox()).toEqual([helpers.entry("b", "patch")]);
    expect(browser.otherTabs.posted).toEqual([{ saved: ["b"], deleted: [] }]);
  });

  it("取り消しを出しているメモを戻したら、取り消しを消す", async () => {
    const { memos } = await loadThree();
    memos.moveToTrash("b");
    memos.restore("b");
    expect(memos.justTrashed).toBeNull();
  });

  it("取り消しを出していない、前に入れたメモを戻しても、取り消しは出したまま", async () => {
    const { memos } = await loadThree();
    memos.moveToTrash("b");
    memos.moveToTrash("c");
    memos.restore("b");
    expect(memos.justTrashed).toBe("c");
  });

  it("取り消すと、直前に入れたメモを戻す", async () => {
    const { memos, getMemo } = await loadThree();
    memos.moveToTrash("b");
    memos.undoTrash();
    expect(ids(memos.list)).toEqual(["c", "b", "a"]);
    expect(memos.justTrashed).toBeNull();
    await idle();
    expect(await getMemo("b")).toEqual(writtenAt("b", 2));
  });
});

describe("完全に削除する(空にしたカード・ゴミ箱の完全に削除)", () => {
  it("ゴミ箱に入れず、取り消しも出さずに端末から消し、保存を待っている編集は保存しない", async () => {
    const { memos, getMemo, getOutbox, helpers, SAVE_DELAY_MS } = await loadThree();
    memos.updateBody("b", "");
    memos.deleteForever("b");
    expect(ids(memos.list)).toEqual(["c", "a"]);
    expect(memos.justTrashed).toBeNull();
    // 端末に書き込み終えてから知らせる(知らせを受けたタブは、端末から読み直すため)
    expect(browser.otherTabs.posted).toEqual([]);

    await advanceClock(SAVE_DELAY_MS);
    expect(await getMemo("b")).toBeUndefined();
    expect(await getOutbox()).toEqual([helpers.entry("b", "delete")]);
    expect(browser.otherTabs.posted).toEqual([{ saved: [], deleted: ["b"] }]);
  });

  it("端末から消せなければ、ほかのタブに知らせない(知らせを受けたタブが、端末に残っているメモを画面から外さないように)", async () => {
    const { memos, getMemo, helpers } = await loadThree();
    silenceErrors();
    helpers.failNextWrite();
    memos.deleteForever("b");
    await idle();
    expect(await getMemo("b")).toEqual(writtenAt("b", 2));
    expect(browser.otherTabs.posted).toEqual([]);
  });

  it("端末から消せなければ、少し置いて消し直し、消せたら、ほかのタブに知らせる(読み込み直しても戻らないように)", async () => {
    const { memos, getMemo, getOutbox, helpers, RETRY_DELAY_MS } = await loadThree();
    silenceErrors();
    helpers.failNextWrite();
    memos.deleteForever("b");
    await idle();
    expect(await getMemo("b")).toBeDefined();

    await advanceClock(RETRY_DELAY_MS);
    expect(await getMemo("b")).toBeUndefined();
    expect(await getOutbox()).toEqual([helpers.entry("b", "delete")]);
    expect(browser.otherTabs.posted).toEqual([{ saved: [], deleted: ["b"] }]);
  });

  it("消し直すまでに、ほかで戻されたメモは、消さない", async () => {
    const { memos, getMemo, helpers, RETRY_DELAY_MS } = await loadThree();
    silenceErrors();
    helpers.failNextWrite();
    memos.deleteForever("b");
    await idle();
    memos.applyOutsideChanges({ saved: [writtenAt("b", 2)], deleted: [] });

    await advanceClock(RETRY_DELAY_MS);
    expect(await getMemo("b")).toBeDefined();
    expect(ids(memos.list)).toEqual(["c", "b", "a"]);
  });

  it("消し直すまでに、ほかで消されたメモは、消し直さず、全てのタブの保存を待つ処理も待たせない", async () => {
    const { memos, getOutbox, helpers, RETRY_DELAY_MS } = await loadThree();
    silenceErrors();
    helpers.failNextWrite();
    memos.deleteForever("b");
    await idle();
    memos.applyOutsideChanges({ saved: [], deleted: ["b"] });

    let done = false;
    void memos.saveAllTabs().then(() => (done = true));
    await idle();
    expect(done).toBe(true);
    await advanceClock(RETRY_DELAY_MS);
    expect(await getOutbox()).toEqual([]);
  });

  it("消せないままなら、全てのタブの保存を待つ処理(サインアウト)が、書けていないものとして数える", async () => {
    const { memos, helpers } = await loadThree();
    silenceErrors();
    helpers.failWrites();
    memos.deleteForever("b");
    await idle();

    let failedWrites: string[] | undefined;
    void memos.saveAllTabs().then((ids) => (failedWrites = ids));
    await advanceClock(SIGN_OUT_WAIT_MS);
    expect(failedWrites).toEqual(["b"]);
  });

  it.each([
    ["消している最中", false],
    ["消し終えた後", true],
  ])(
    "%sに、それより前に始まった受け取り・読み直しが同じメモを届けても、一覧に戻さない(端末とサーバでは消えているため)",
    async (_, written) => {
      const { memos, getMemo } = await loadThree();
      memos.deleteForever("b");
      if (written) await idle();
      memos.applyOutsideChanges({ saved: [writtenAt("b", 2)], deleted: [] });
      expect(ids(memos.list)).toEqual(["c", "a"]);
      await idle();
      expect(await getMemo("b")).toBeUndefined();
    },
  );

  it("ゴミ箱の中のメモも消す。取り消しを出していれば消す(もう戻せないため)", async () => {
    const { memos, getMemo } = await loadThree();
    memos.moveToTrash("b");
    memos.deleteForever("b");
    expect(memos.trashed).toEqual([]);
    expect(memos.justTrashed).toBeNull();
    await idle();
    expect(await getMemo("b")).toBeUndefined();
  });
});

describe("画面を離れるとき", () => {
  it.each([
    ["画面を閉じる(pagehide)", () => browser.dispatch("pagehide")],
    ["画面が裏に回る", () => browser.setVisibility("hidden")],
  ])("%s と、保存を待っている編集を、その場で保存する", async (_, leave) => {
    const { memos, getMemo } = await loadThree();
    memos.updateBody("a", "編集");

    leave();
    await idle();
    expect(await getMemo("a")).toEqual(editedAt("a", 1, "編集"));
  });

  it("カードが消える最中に本文の欄から離れても、最後に打った本文を保存する", async () => {
    const { memos, getMemo, whenTornDown, flushSync } = await loadThree();
    whenTornDown(
      () => memos.list,
      () => memos.blurBody("a"),
    );
    memos.updateBody("a", "最後に打った本文");
    flushSync();
    await idle();
    expect((await getMemo("a"))?.body).toBe("最後に打った本文");
  });

  it("空にしたメモは、本文の欄から離れてもすぐには保存しない(カードからも離れたのなら、すぐ後で消すため)", async () => {
    const { memos, getOutbox } = await loadThree();
    memos.updateBody("a", " ");
    memos.blurBody("a");
    await idle();
    expect(await getOutbox()).toEqual([]);
  });
});

// 前の画面が保存し終えずになくなった後の画面。前の画面の時計は進めない
describe("保存し終える前に画面がなくなった後", () => {
  async function reopen() {
    vi.resetModules();
    const loaded = await load();
    await loaded.memos.load();
    return loaded;
  }

  it("打ち始めた文字は、その場で残り、次に開いたときに一覧に出て、保存して送信待ちに積む。ほかのタブにも知らせる", async () => {
    const { memos } = await loadThree();
    memos.updateBody("a", "編");
    await idle();

    const next = await reopen();
    expect(inList(next.memos, "a")).toEqual(editedAt("a", 1, "編"));
    expect(await next.getMemo("a")).toEqual(editedAt("a", 1, "編"));
    expect(await next.getOutbox()).toEqual([next.helpers.entry("a", "patch")]);
    expect(browser.otherTabs.posted).toEqual([{ saved: ["a"], deleted: [] }]);
  });

  it("空にしたことも残る(消した本文を戻さないように)", async () => {
    const { memos } = await loadThree();
    memos.updateBody("a", "");
    await idle();

    const next = await reopen();
    expect(inList(next.memos, "a")?.body).toBe("");
  });

  it("続けて打った文字も、そのたびに残す(離れるときに残すのは、間に合わないことがあるため)", async () => {
    const { memos } = await loadThree();
    memos.updateBody("a", "編");
    memos.updateBody("a", "編集");
    await idle();

    const next = await reopen();
    expect(inList(next.memos, "a")?.body).toBe("編集");
  });

  it("打つたびに残した文字を、先に始まった画像の保存が消していても、画面を閉じるときに残し直す。閉じるときの保存が終わらなくても残る", async () => {
    const { memos, helpers, getUnsaved } = await loadThree();
    memos.updateBody("a", "編");
    memos.addImages("a", [attached("x")]);
    memos.updateBody("a", "編集");
    await idle();
    expect(await getUnsaved()).toEqual([]);
    silenceErrors();
    helpers.failMemoWrites();
    browser.dispatch("pagehide");
    await idle();
    vi.restoreAllMocks();

    const next = await reopen();
    expect(inList(next.memos, "a")?.body).toBe("編集");
  });

  it("届いてまだ出していない本文があるメモに、長すぎる本文を書いても、届いた本文を前の本文に戻さない", async () => {
    const { memos, getMemo, getOutbox, applyRemoteMemos, helpers } = await loadThree();
    memos.focusBody("a");
    memos.applyOutsideChanges(await applyRemoteMemos([helpers.remoteMemo("a", "届いた本文")], 1));
    memos.updateBody("a", "あ".repeat(MAX_BODY_LENGTH + 1));
    memos.blurBody("a");
    await idle();
    await memos.takeUpUnsaved();
    expect((await getMemo("a"))?.body).toBe("届いた本文");
    expect(await getOutbox()).toEqual([]);
  });

  describe("長すぎて保存しない本文を打っていたとき", () => {
    const tooLong = "あ".repeat(MAX_BODY_LENGTH + 1);

    // 長すぎる本文を打って(その前に短い本文を打っていれば、それも)、閉じ、開き直す
    async function reopenTooLong(before?: string) {
      const { memos } = await loadThree();
      if (before !== undefined) memos.updateBody("a", before);
      memos.updateBody("a", tooLong);
      browser.dispatch("pagehide");
      await idle();
      return reopen();
    }

    it("次に開いたときも一覧に出し、続きから直せる。短くするまで、メモには保存せず、送信待ちにも積まない", async () => {
      const { memos, getMemo, getOutbox, getUnsaved, SAVE_DELAY_MS } = await reopenTooLong();
      await memos.takeUpUnsaved();
      expect(inList(memos, "a")?.body).toBe(tooLong);
      expect(await getMemo("a")).toEqual(writtenAt("a", 1));
      expect(await getOutbox()).toEqual([]);

      memos.updateBody("a", "縮めた");
      await advanceClock(SAVE_DELAY_MS);
      expect((await getMemo("a"))?.body).toBe("縮めた");
      expect(await getUnsaved()).toEqual([]);
    });

    it("長くなる前に打って、保存を待っていた本文は保存し、長い本文も残す", async () => {
      const { memos, getMemo } = await reopenTooLong("短い編集");
      expect((await getMemo("a"))?.body).toBe("短い編集");
      expect(inList(memos, "a")?.body).toBe(tooLong);
    });

    it("時間がたっていても出す", async () => {
      const { memos, helpers, keepUnsaved, JUST_TYPED_MS } = await load();
      await helpers.saveMemoSent(writtenAt("a", 1));
      const updatedAt = NOW - JUST_TYPED_MS;
      keepUnsaved({ store: "memos", id: "a", text: tooLong, updatedAt });
      await memos.load();
      expect(inList(memos, "a")?.body).toBe(tooLong);
    });

    it("読み込んでいる間に打った本文は、残っていた長い本文に替えない", async () => {
      const { memos, helpers, keepUnsaved } = await load();
      await helpers.saveMemoSent(writtenAt("a", 1));
      memos.applyOutsideChanges({ saved: [writtenAt("a", 1)], deleted: [] });
      keepUnsaved({ store: "memos", id: "a", text: tooLong, updatedAt: NOW });
      whenReadingAll("memos", () => memos.updateBody("a", "いま打った"));
      await memos.load();
      expect(inList(memos, "a")?.body).toBe("いま打った");
    });

    it("開き直した後に違う本文を受け取ったら、そちらを出し、長い本文は捨てる(ほかで直した本文を隠して、上書きしないように)", async () => {
      const { memos, applyRemoteMemos, helpers, getUnsaved } = await reopenTooLong();
      memos.applyOutsideChanges(await applyRemoteMemos([helpers.remoteMemo("a", "届いた本文")], 1));
      expect(inList(memos, "a")?.body).toBe("届いた本文");
      expect(await memos.saveAllTabs()).toEqual([]);
      expect(await getUnsaved()).toEqual([]);

      // もう長い本文を持っていないため、次に届いた本文も、ふつうに出す
      memos.applyOutsideChanges({ saved: [writtenAt("a", 1, "届いた本文")], deleted: [] });
      expect(inList(memos, "a")?.body).toBe("届いた本文");
    });

    it("開き直した後に欄を選んでいれば、届いた本文は、離れてから出す", async () => {
      const { memos } = await reopenTooLong();
      memos.focusBody("a");
      memos.applyOutsideChanges({ saved: [writtenAt("a", 1, "届いた本文")], deleted: [] });
      expect(inList(memos, "a")?.body).toBe(tooLong);
      expect(memos.arrivedBody("a")).toBe("届いた本文");
      memos.blurBody("a");
      await idle();
      memos.applyOutsideChanges({ saved: [writtenAt("a", 1, "次に届いた本文")], deleted: [] });
      expect(inList(memos, "a")?.body).toBe("次に届いた本文");
    });

    it("開き直した後も、本文が同じ変更なら、長い本文を出したまま、ほかの項目だけを替える", async () => {
      const { memos } = await reopenTooLong();
      const changed = { ...writtenAt("a", 1), categoryId: "c1" };
      memos.applyOutsideChanges({ saved: [changed], deleted: [] });
      expect(inList(memos, "a")).toEqual({ ...changed, body: tooLong });
    });

    it("開き直した後に続きを打ったら、違う本文を受け取っても、打った本文を出したままにする", async () => {
      const { memos } = await reopenTooLong();
      memos.updateBody("a", tooLong + "い");
      memos.applyOutsideChanges({ saved: [writtenAt("a", 1, "届いた本文")], deleted: [] });
      expect(inList(memos, "a")?.body).toBe(tooLong + "い");
    });

    it("開き直した後に、ほかの端末でゴミ箱に入れたら、ゴミ箱には保存した本文を出す", async () => {
      const { memos } = await reopenTooLong();
      memos.applyOutsideChanges({ saved: [{ ...writtenAt("a", 1), trashedAt: 9 }], deleted: [] });
      expect(memos.trashed.map(({ body }) => body)).toEqual(["a"]);
    });

    it("ほかの端末でゴミ箱に入れたら、サインアウトの前(saveAllTabs)にも残し直さない", async () => {
      const { memos, getUnsaved, applyRemoteMemos, helpers } = await loadThree();
      memos.updateBody("a", tooLong);
      await idle();
      const trashed = { ...helpers.remoteMemo("a"), trashedAt: 9 };
      memos.applyOutsideChanges(await applyRemoteMemos([trashed], 1));
      await memos.saveAllTabs();
      expect(await getUnsaved()).toEqual([]);
    });

    it("まだ受け取っていないメモの本文が残っていても、ほかのメモを読み込む", async () => {
      const { memos, helpers, keepUnsaved } = await load();
      await helpers.saveMemoSent(writtenAt("b", 1));
      void keepUnsaved({ store: "memos", id: "a", text: tooLong, updatedAt: NOW });
      await memos.load();
      expect(ids(memos.list)).toEqual(["b"]);
    });

    it("端末に残せなければ、少し置いて残し直す", async () => {
      const { memos, helpers, getUnsaved, RETRY_DELAY_MS } = await loadThree();
      silenceErrors();
      const writeAgain = helpers.failWrites();
      memos.updateBody("a", tooLong);
      await idle();
      expect(await getUnsaved()).toEqual([]);
      writeAgain();
      await advanceClock(RETRY_DELAY_MS);
      expect(await getUnsaved()).toMatchObject([{ id: "a", text: tooLong }]);
    });

    it("端末に残せないまま短くしたら、もう残し直さない", async () => {
      const { memos, helpers, getUnsaved, RETRY_DELAY_MS } = await loadThree();
      silenceErrors();
      const writeAgain = helpers.failWrites();
      memos.updateBody("a", tooLong);
      await idle();
      writeAgain();
      memos.updateBody("a", "縮めた");
      memos.blurBody("a");
      await idle();
      await advanceClock(RETRY_DELAY_MS);
      expect(await getUnsaved()).toEqual([]);
    });

    it("ゴミ箱に入れて捨てた長い本文は、次に開いても出さない", async () => {
      const { memos } = await loadThree();
      memos.updateBody("a", tooLong);
      memos.moveToTrash("a");
      await idle();
      const next = await reopen();
      expect(next.memos.trashed.map(({ body }) => body)).toEqual(["a"]);
    });
  });

  it("開いている間は、閉じたタブが残した文字を、頼まれたときに一覧に出し(takeUpUnsaved)、ほかのタブにも知らせる", async () => {
    const { memos, getMemo, keepUnsaved } = await loadThree();
    keepUnsaved({ store: "memos", id: "a", text: "閉じたタブの文字", updatedAt: NOW });
    await memos.takeUpUnsaved();
    expect(inList(memos, "a")).toEqual(editedAt("a", 1, "閉じたタブの文字"));
    expect(await getMemo("a")).toEqual(editedAt("a", 1, "閉じたタブの文字"));
    expect(browser.otherTabs.posted).toEqual([{ saved: ["a"], deleted: [] }]);
  });

  it("どこかのタブがカードを使っている間は重ねず、使い終えたら重ねる(打っている途中の本文を、その度に送らないように)", async () => {
    const { memos, keepUnsaved } = await loadThree();
    keepUnsaved({ store: "memos", id: "a", text: "打っている途中", updatedAt: NOW });
    const release = memos.useCard("a");
    await memos.takeUpUnsaved();
    expect(inList(memos, "a")?.body).toBe("a");
    release();
    await idle();
    await memos.takeUpUnsaved();
    expect(inList(memos, "a")?.body).toBe("打っている途中");
  });

  it("読み終える前に、同じメモを受け取って一覧に出していても、残した文字を出す", async () => {
    const { memos, helpers, keepUnsaved } = await load();
    await helpers.saveMemoSent(writtenAt("a", 1));
    keepUnsaved({ store: "memos", id: "a", text: "残した文字", updatedAt: NOW });
    await memos.applyReceived({ saved: [writtenAt("a", 1)], deleted: [] }, false);
    await memos.load();
    expect(inList(memos, "a")?.body).toBe("残した文字");
  });

  it("時間がたっていれば、読み込んだときには重ねない(ほかの端末で直しているかもしれないため)", async () => {
    const { memos, helpers, keepUnsaved, JUST_TYPED_MS } = await load();
    await helpers.saveMemoSent(writtenAt("a", 1));
    const updatedAt = NOW - JUST_TYPED_MS;
    keepUnsaved({ store: "memos", id: "a", text: "前に残した文字", updatedAt });
    await memos.load();
    expect(inList(memos, "a")?.body).toBe("a");
  });

  it("届いてまだ出していない本文があるメモをゴミ箱に入れても、手元の前の本文は残さない(届いた本文を戻さないように)", async () => {
    const { memos, getMemo, applyRemoteMemos, helpers } = await loadThree();
    memos.focusBody("a");
    const received = await applyRemoteMemos([helpers.remoteMemo("a", "届いた本文")], 1);
    memos.applyOutsideChanges(received);
    helpers.failMemoWrites();
    silenceErrors();
    memos.moveToTrash("a");
    await idle();
    vi.restoreAllMocks();

    const next = await reopen();
    await next.memos.takeUpUnsaved();
    expect((await getMemo("a"))?.body).toBe("届いた本文");
  });

  describe("空にしたメモを消すところだったとき(閉じる・離れる)", () => {
    // 空にして、その保存を終えた・始めた・待つ間に、消し始めて、画面がなくなる
    async function leaveEmpty(save: "終えた" | "始めた" | "待つ") {
      const { memos, helpers, SAVE_DELAY_MS } = await loadThree();
      memos.updateBody("a", "");
      if (save === "終えた") await advanceClock(SAVE_DELAY_MS);
      silenceErrors();
      helpers.failMemoWrites();
      if (save === "始めた") vi.advanceTimersByTime(SAVE_DELAY_MS);
      memos.deleteForever("a");
      await idle();
      vi.restoreAllMocks();
      return reopen();
    }

    it.each(["終えた", "始めた", "待つ"] as const)(
      "受け取り終えたら消し、一覧から外して、ほかのタブにも知らせる(空にしたことの保存: %s)",
      async (save) => {
        const { memos, getMemo, getOutbox, helpers } = await leaveEmpty(save);
        expect(inList(memos, "a")?.body).toBe("");
        await helpers.markAllSent();
        await memos.takeUpUnsaved();
        expect(ids(memos.list)).toEqual(["c", "b"]);
        expect(await getMemo("a")).toBeUndefined();
        expect(await getOutbox()).toEqual([helpers.entry("a", "delete")]);
        expect(browser.otherTabs.posted).toContainEqual({ saved: ["a"], deleted: [] });
      },
    );

    it("離れる前に、ほかのタブが本文を書いていれば(まだ知らされていない)、消さず、空にも戻さない", async () => {
      const { memos, helpers, putMemo, SAVE_DELAY_MS } = await loadThree();
      memos.updateBody("a", "");
      await advanceClock(SAVE_DELAY_MS);
      await putMemo(editedAt("a", 1, "ほかのタブで書いた"), ["body"]);
      silenceErrors();
      helpers.failMemoWrites();
      memos.deleteForever("a");
      await idle();
      vi.restoreAllMocks();

      const next = await reopen();
      await helpers.markAllSent();
      await next.memos.takeUpUnsaved();
      expect(inList(next.memos, "a")?.body).toBe("ほかのタブで書いた");
    });

    it("開き直した後に、長すぎて保存しない本文を書いていれば、消さない", async () => {
      const { memos, helpers } = await leaveEmpty("終えた");
      const tooLong = "あ".repeat(MAX_BODY_LENGTH + 1);
      memos.updateBody("a", tooLong);
      await idle();
      await helpers.markAllSent();
      await memos.takeUpUnsaved();
      expect(inList(memos, "a")?.body).toBe(tooLong);
    });
  });

  it("空にしてすぐ閉じるときは、保存を始めず、空にしたことだけを残す(その後の削除を残す書き込みが、保存を待たないように)。打ったときに残した分が消えていても残す", async () => {
    const { memos, getMemo, getUnsaved, SAVE_DELAY_MS } = await loadThree();
    memos.updateBody("a", "消す前");
    // 画像の保存に待たされた「消す前」の保存が、後から残した分を消す
    memos.add("画像の付いたメモ", null, [attached("x")]);
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    memos.updateBody("a", " ");
    await idle();
    expect(await getUnsaved()).toEqual([]);
    browser.dispatch("pagehide");
    await idle();
    expect((await getMemo("a"))?.body).toBe("消す前");
    const next = await reopen();
    expect(inList(next.memos, "a")?.body).toBe(" ");
  });

  it.each([
    ["画像だけのメモ", { body: "", images: [memoImage("i")] }],
    ["空のメモ", { body: "" }],
  ])(
    "%sの、書けずに書き直しを待っているほかの変更は、閉じるときにすぐ書き直す",
    async (_, fields) => {
      const { memos, getMemo, helpers } = await load();
      await helpers.saveMemoSent({ ...writtenAt("a", 1), ...fields });
      await memos.load();
      silenceErrors();
      helpers.failNextWrite();
      memos.moveToTrash("a");
      await idle();
      browser.dispatch("pagehide");
      await idle();
      expect((await getMemo("a"))?.trashedAt).toBe(NOW);
    },
  );

  it("画像のあるメモの本文を消して欄から離れたら、すぐ保存する(空のメモではなく、消さないため)", async () => {
    const { memos, getMemo, helpers } = await load();
    await helpers.saveMemoSent({ ...writtenAt("a", 1), images: [memoImage("i")] });
    await memos.load();
    memos.updateBody("a", "");
    memos.blurBody("a");
    await idle();
    expect((await getMemo("a"))?.body).toBe("");
  });

  it("空にしたメモも、画面が裏に回るときは、その場で保存する(止められた後で、ほかの端末で書いた本文を空で上書きしないように)", async () => {
    const { memos, getOutbox } = await loadThree();
    memos.updateBody("a", "");
    browser.setVisibility("hidden");
    await idle();
    expect(await getOutbox()).toMatchObject([{ id: "a", op: "patch" }]);
  });

  it("空にしたメモも、サインアウトの前(saveAllTabs)には、その場で保存する", async () => {
    const { memos, getMemo } = await loadThree();
    memos.updateBody("a", "");
    void memos.saveAllTabs();
    await idle();
    expect((await getMemo("a"))?.body).toBe("");
  });

  it("画像のあるメモの本文を消してすぐ閉じるときは、すぐ保存する(空のメモではなく、消さないため)", async () => {
    const { memos, getMemo, helpers } = await load();
    await helpers.saveMemoSent({ ...writtenAt("a", 1), images: [memoImage("i")] });
    await memos.load();
    memos.updateBody("a", "");
    browser.dispatch("pagehide");
    await idle();
    expect((await getMemo("a"))?.body).toBe("");
  });

  it("空でないメモを完全に削除し終えなかったら、残ったままにし、消すところだった印も残さない", async () => {
    const { memos, helpers, getUnsaved } = await loadThree();
    silenceErrors();
    helpers.failMemoWrites();
    memos.deleteForever("a");
    await idle();
    vi.restoreAllMocks();
    expect(await getUnsaved()).toEqual([]);

    const next = await reopen();
    await next.memos.takeUpUnsaved();
    expect(inList(next.memos, "a")).toEqual(writtenAt("a", 1));
  });
});

describe("打ち続けている間", () => {
  // 間を空けずに、ms の間、打ち続ける
  async function keepTyping(memos: Memos, ms: number): Promise<void> {
    for (let typed = 0; typed < ms; typed += 100) {
      memos.updateBody("a", `打った${typed}`);
      await advanceClock(100);
    }
  }

  it("手が止まらなくても、決まった時間ごとに保存する。それまでは保存しない", async () => {
    const { memos, getMemo, MAX_SAVE_WAIT_MS } = await loadThree();
    await keepTyping(memos, MAX_SAVE_WAIT_MS - 100);
    expect((await getMemo("a"))?.body).toBe("a");
    await keepTyping(memos, 100);
    expect((await getMemo("a"))?.body).toBe("打った0");

    await keepTyping(memos, MAX_SAVE_WAIT_MS - 100);
    expect((await getMemo("a"))?.body).toBe("打った0");
    await keepTyping(memos, 100);
    expect((await getMemo("a"))?.updatedAt).toBeGreaterThan(NOW + MAX_SAVE_WAIT_MS);
  });
});

describe("全てのタブの保存を待つ(saveAllTabs)", () => {
  it("ほかのタブで保存を待っている編集が、端末に書き終わるまで待つ", async () => {
    const otherTab = await loadThree();
    otherTab.memos.updateBody("a", "編集");
    vi.resetModules();
    const { memos, getMemo, SAVE_DELAY_MS } = await load();

    let done = false;
    const saved = memos.saveAllTabs().then(() => (done = true));
    await idle();
    expect(done).toBe(false);
    await advanceClock(SAVE_DELAY_MS);
    await saved;
    expect(await getMemo("a")).toEqual(editedAt("a", 1, "編集"));
  });

  it("このタブで保存を待っている編集は、時計を進めなくても、その場で保存する", async () => {
    const { memos, getMemo } = await loadThree();
    memos.updateBody("a", "編集");

    let done = false;
    void memos.saveAllTabs().then(() => (done = true));
    await idle();
    expect(done).toBe(true);
    expect(await getMemo("a")).toEqual(editedAt("a", 1, "編集"));
  });

  it.each([
    [
      "本文の編集",
      (memos: Memos) => memos.updateBody("a", "書けなかった編集"),
      { body: "書けなかった編集" },
    ],
    ["ゴミ箱への移動", (memos: Memos) => memos.moveToTrash("a"), { trashedAt: NOW }],
  ])(
    "%sを端末に書けなかったら、その場で書き直し、書き終えたら待ち終える",
    async (_, edit, written) => {
      const { memos, getMemo, helpers, SAVE_DELAY_MS } = await loadThree();
      silenceErrors();
      helpers.failNextWrite();
      edit(memos);
      await advanceClock(SAVE_DELAY_MS);
      await idle();

      let done = false;
      void memos.saveAllTabs().then(() => (done = true));
      await idle();
      expect(done).toBe(true);
      expect(await getMemo("a")).toEqual(expect.objectContaining(written));
    },
  );

  it("ほかのタブで書けなかった編集は、書き直して書き終えるまで待つ(書き込んでいる最中に待ち始めても)", async () => {
    const otherTab = await loadThree();
    vi.resetModules();
    const { memos, getMemo, SAVE_DELAY_MS, RETRY_DELAY_MS } = await load();
    silenceErrors();
    otherTab.helpers.failNextWrite();
    otherTab.memos.updateBody("a", "書けなかった編集");
    vi.advanceTimersByTime(SAVE_DELAY_MS);

    let done = false;
    const saved = memos.saveAllTabs().then(() => (done = true));
    await idle();
    expect(done).toBe(false);
    await advanceClock(RETRY_DELAY_MS);
    await saved;
    expect(await getMemo("a")).toEqual(editedAt("a", 1, "書けなかった編集"));
  });

  it("ほかのタブで書けないままなら、書けていないメモの ID を返す", async () => {
    const otherTab = await loadThree();
    silenceErrors();
    otherTab.helpers.failWrites();
    otherTab.memos.updateBody("a", "書けなかった編集");
    otherTab.memos.updateBody("b", "書けなかった編集");
    await advanceClock(otherTab.SAVE_DELAY_MS);
    vi.resetModules();
    const { memos } = await load();

    let failedWrites: string[] | undefined;
    void memos.saveAllTabs().then((ids) => (failedWrites = ids));
    await advanceClock(SIGN_OUT_WAIT_MS);
    expect(failedWrites?.toSorted()).toEqual(["a", "b"]);
  });

  it("ほかのタブで書き直して書けたメモは、書けていないとしない。ほかのメモを打ち続けて待ちきれなければ、そう伝える(EditsHeldUpError)", async () => {
    const otherTab = await loadThree();
    silenceErrors();
    otherTab.helpers.failNextWrite();
    otherTab.memos.updateBody("a", "書けなかった編集");
    await advanceClock(otherTab.SAVE_DELAY_MS);
    vi.resetModules();
    const { memos } = await load();

    const saving = memos.saveAllTabs().catch((error: Error) => error.name);
    // 書き直しで書けた後も、ほかのメモを打ち続ける。打ち続けていても一定の時間で保存するため、
    // 2つのメモをずらして打ち、どちらかの保存をいつも待っているようにする
    for (let i = 0; i < 30; i++) {
      otherTab.memos.updateBody("b", `打ち続ける${i}`);
      if (i >= 4) otherTab.memos.updateBody("c", `打ち続ける${i}`);
      await advanceClock(400);
    }
    expect(await saving).toBe("EditsHeldUpError");
  });

  it("ほかのタブで、保存を待っている編集のメモを完全に削除したら、待たない", async () => {
    const otherTab = await loadThree();
    otherTab.memos.updateBody("a", "編集");
    otherTab.memos.deleteForever("a");
    vi.resetModules();
    const { memos } = await load();

    let done = false;
    void memos.saveAllTabs().then(() => (done = true));
    await idle();
    expect(done).toBe(true);
  });

  it("ほかのタブで、保存を待っている編集のメモが、受け取った削除で消えたら、待たない", async () => {
    const otherTab = await loadThree();
    otherTab.memos.updateBody("a", "編集");
    otherTab.memos.applyOutsideChanges({ saved: [], deleted: ["a"] });
    vi.resetModules();
    const { memos } = await load();

    let done = false;
    void memos.saveAllTabs().then(() => (done = true));
    await idle();
    expect(done).toBe(true);
  });
});

describe("受け取った変更(applyOutsideChanges)", () => {
  it("保存されたメモは、足すか置き換えて、新しい順に並べ直す", async () => {
    const { memos } = await loadThree();
    memos.applyOutsideChanges({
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
    memos.applyOutsideChanges({ saved: [], deleted: ["b"] });
    expect(ids(memos.list)).toEqual(["c", "a"]);
    await idle();
    expect(await getMemo("b")).toEqual(writtenAt("b", 2));
    expect(browser.otherTabs.posted).toEqual([]);
  });

  it("ほかで削除されたメモは、それより前に始まった受け取り・読み直しが届けても、一覧に戻さない", async () => {
    const { memos } = await loadThree();
    memos.applyOutsideChanges({ saved: [], deleted: ["b"] });
    memos.applyOutsideChanges({ saved: [writtenAt("b", 2)], deleted: [] });
    expect(ids(memos.list)).toEqual(["c", "a"]);
  });

  it("入力中(保存を待っている)のメモの本文は、上書きしない", async () => {
    const { memos, getMemo, SAVE_DELAY_MS } = await loadThree();
    memos.updateBody("a", "手元の編集");
    memos.applyOutsideChanges({ saved: [writtenAt("a", 1, "ほかの端末の内容")], deleted: [] });
    expect(inList(memos, "a")?.body).toBe("手元の編集");

    await advanceClock(SAVE_DELAY_MS);
    expect((await getMemo("a"))?.body).toBe("手元の編集");
  });

  it("保存を始めた直後(端末に書き込み終える前)に、それより前に始まった受け取りが届いても、打った本文を戻さない", async () => {
    const { memos, getMemo, applyRemoteMemos, SAVE_DELAY_MS } = await loadThree();
    memos.updateBody("a", "手元の編集");
    // 受け取りが端末に書き込み始めた後に、保存の時刻が来る(保存は、受け取りの書き込みの後に、端末に書き込む)
    const receiving = applyRemoteMemos([{ ...writtenAt("a", 1, "前の内容"), deletedAt: null }], 1);
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    await memos.applyReceived(await receiving, false);
    expect(inList(memos, "a")?.body).toBe("手元の編集");

    await idle();
    expect((await getMemo("a"))?.body).toBe("手元の編集");
  });

  it("保存を始めた直後に、それより前に始まった受け取りが、ほかの端末で変えた項目を届けても、送り返さず、画面にも出す", async () => {
    const { memos, getMemo, getOutbox, applyRemoteMemos, SAVE_DELAY_MS } = await loadThree();
    memos.updateBody("a", "手元の編集");
    const other = { ...writtenAt("a", 1), categoryId: "c1", images: [memoImage("i1")] };
    const receiving = applyRemoteMemos([{ ...other, deletedAt: null }], 1);
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    await memos.applyReceived(await receiving, false);
    const merged = { ...other, body: "手元の編集", updatedAt: NOW };
    expect(inList(memos, "a")).toEqual(merged);

    await idle();
    expect(await getMemo("a")).toEqual(merged);
    expect(await getOutbox()).toEqual([
      expect.objectContaining({ changed: ["body", "updatedAt"] }),
    ]);
    // 受け取った変更の知らせの後に、書いた行を知らせる
    expect(browser.otherTabs.posted.at(-1)).toEqual({ saved: ["a"], deleted: [] });
  });

  it("ゴミ箱に入れた直後に、それより前に始まった受け取りが届いても、ゴミ箱から戻さず、受け取った本文は出す", async () => {
    const { memos, getMemo, applyRemoteMemos } = await loadThree();
    const receiving = applyRemoteMemos(
      [{ ...writtenAt("a", 1, "ほかの端末の内容"), deletedAt: null }],
      1,
    );
    memos.moveToTrash("a");
    await memos.applyReceived(await receiving, false);
    const merged = { ...writtenAt("a", 1, "ほかの端末の内容"), trashedAt: NOW };
    expect(memos.trashed).toEqual([merged]);

    await idle();
    expect(await getMemo("a")).toEqual(merged);
  });

  it("書き込みが2つ重なっている間は、どちらの項目も上書きしない", async () => {
    const { memos, applyRemoteMemos } = await loadThree();
    const receiving = applyRemoteMemos(
      [{ ...writtenAt("a", 1, "ほかの端末の内容"), deletedAt: null }],
      1,
    );
    memos.moveToTrash("a");
    memos.addImages("a", [attached("x")]);
    await memos.applyReceived(await receiving, false);
    expect(memos.trashed).toEqual([
      expect.objectContaining({
        body: "ほかの端末の内容",
        trashedAt: NOW,
        images: [expect.anything()],
      }),
    ]);
  });

  it("端末に保存できなければ、ほかのタブに知らせない(保存していないものを、ほかのタブに出さないように)", async () => {
    const { memos, helpers } = await loadThree();
    silenceErrors();
    helpers.failNextWrite();
    memos.moveToTrash("a");
    await idle();
    expect(browser.otherTabs.posted).toEqual([]);
  });

  it("端末に保存できなかった項目は、次の保存で一緒に書く(ほかの項目だけを保存して、失敗した内容を失わないように)", async () => {
    const { memos, getMemo, helpers, SAVE_DELAY_MS } = await loadThree();
    silenceErrors();
    helpers.failNextWrite();
    memos.updateBody("a", "書けなかった編集");
    await advanceClock(SAVE_DELAY_MS);
    await idle();
    memos.moveToTrash("a");
    await idle();
    expect(await getMemo("a")).toEqual(
      expect.objectContaining({ body: "書けなかった編集", trashedAt: NOW + SAVE_DELAY_MS }),
    );
  });

  it("端末に保存できなかった項目は、編集し直さなくても、少し置いて書き直す(読み込み直しても失わないように)", async () => {
    const { memos, getMemo, helpers, SAVE_DELAY_MS, RETRY_DELAY_MS } = await loadThree();
    silenceErrors();
    helpers.failNextWrite();
    memos.updateBody("a", "書けなかった編集");
    await advanceClock(SAVE_DELAY_MS);
    // 容量の不足等が続く間、編集の保存と同じ間隔で失敗を繰り返さないように、間を長く置く
    await advanceClock(RETRY_DELAY_MS - 1);
    expect(await getMemo("a")).toEqual(writtenAt("a", 1));

    await advanceClock(1);
    expect(await getMemo("a")).toEqual(editedAt("a", 1, "書けなかった編集"));
  });

  it("書き込んでいる間に続けて編集したら、書けなかった項目も、その編集の保存で一緒に書く(書き直しまで待たせない)", async () => {
    const { memos, getMemo, helpers, SAVE_DELAY_MS } = await loadThree();
    silenceErrors();
    helpers.failNextWrite();
    memos.updateBody("a", "書けなかった編集");
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    memos.updateBody("a", "続けた編集");
    await idle();

    await advanceClock(SAVE_DELAY_MS);
    await idle();
    expect(await getMemo("a")).toEqual(editedAt("a", 1, "続けた編集", NOW + SAVE_DELAY_MS));
  });

  it("書けなかった項目が残っている間は、同じメモのほかの項目を保存できても、書けていないと知らせ続ける(書き直せたらやめる)", async () => {
    const { memos, helpers, onFailedWritesChanged, SAVE_DELAY_MS, RETRY_DELAY_MS } =
      await loadThree();
    silenceErrors();
    let failing = false;
    onFailedWritesChanged((value) => (failing = value));
    helpers.failNextWrite();
    memos.updateBody("a", "書けなかった編集");
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    // 本文を書き込んでいる間に、本文を含まない保存を始める
    memos.moveToTrash("a");
    await idle();
    expect(failing).toBe(true);

    await advanceClock(RETRY_DELAY_MS);
    expect(failing).toBe(false);
  });

  it("書き直しを待っている間に画面を離れたら、その場で書き直す", async () => {
    const { memos, getMemo, helpers, SAVE_DELAY_MS } = await loadThree();
    silenceErrors();
    helpers.failNextWrite();
    memos.updateBody("a", "書けなかった編集");
    await advanceClock(SAVE_DELAY_MS);
    await idle();

    browser.dispatch("pagehide");
    await idle();
    expect(await getMemo("a")).toEqual(editedAt("a", 1, "書けなかった編集"));
  });

  it("書き直しを待っている間に、ほかで消されたメモは、書き直さない", async () => {
    const { memos, getMemo, helpers, SAVE_DELAY_MS, RETRY_DELAY_MS } = await loadThree();
    silenceErrors();
    helpers.failNextWrite();
    memos.updateBody("a", "書けなかった編集");
    await advanceClock(SAVE_DELAY_MS);
    await idle();
    await helpers.removeMemo("a");
    memos.applyOutsideChanges({ saved: [], deleted: ["a"] });

    await advanceClock(RETRY_DELAY_MS);
    await idle();
    expect(await getMemo("a")).toBeUndefined();
  });

  it("消した後に、それより前に始まった読み直しで戻ったメモを編集したら、一覧から外し、書き直さない(端末にもう行がないため)", async () => {
    const loaded = await loadThree();
    const { memos, getMemo, getOutbox, helpers, SAVE_DELAY_MS, RETRY_DELAY_MS } = loaded;
    await loaded.applyRemoteMemos([], 0);
    await helpers.removeMemo("a");
    memos.updateBody("a", "消えたメモへの編集");
    await advanceClock(SAVE_DELAY_MS);
    await idle();
    expect(inList(memos, "a")).toBeUndefined();

    let done = false;
    void memos.saveAllTabs().then(() => (done = true));
    await idle();
    expect(done).toBe(true);
    await advanceClock(RETRY_DELAY_MS);
    await idle();
    expect(await getMemo("a")).toBeUndefined();
    expect(await getOutbox()).toEqual([helpers.entry("a", "delete")]);
  });

  it("端末の保存を譲った後に書けなかった編集は、書き直さない(書けないまま、ほかのタブのサインアウトを待たせないように)", async () => {
    const { memos, SAVE_DELAY_MS, RETRY_DELAY_MS, DB_NAME } = await loadThree();
    const error = silenceErrors();
    await openNewerVersion(DB_NAME);
    memos.updateBody("a", "書けなかった編集");
    await advanceClock(SAVE_DELAY_MS);
    await idle();
    expect(error).toHaveBeenCalledOnce();

    let done = false;
    void memos.saveAllTabs().then(() => (done = true));
    await idle();
    expect(done).toBe(true);
    await advanceClock(RETRY_DELAY_MS);
    await idle();
    expect(error).toHaveBeenCalledOnce();
  });

  it("保存し終えた後は、受け取った本文を出す", async () => {
    const { memos, SAVE_DELAY_MS } = await loadThree();
    memos.updateBody("a", "手元の編集");
    await advanceClock(SAVE_DELAY_MS);
    await idle();
    memos.applyOutsideChanges({ saved: [writtenAt("a", 1, "ほかの端末の内容")], deleted: [] });
    expect(inList(memos, "a")?.body).toBe("ほかの端末の内容");
  });

  describe("本文の欄を選んで、手を止めている間(保存し終えた後)", () => {
    it("届いた本文は、欄から離れるまで出さない。ほかの項目はすぐ出す(本文を替えると、カーソルが動き、変換も切れるため)", async () => {
      const { memos } = await loadThree();
      memos.focusBody("a");
      memos.applyOutsideChanges({
        saved: [{ ...writtenAt("a", 1, "ほかの端末の内容"), categoryId: "c1" }],
        deleted: [],
      });
      expect(inList(memos, "a")).toEqual({ ...writtenAt("a", 1), categoryId: "c1" });

      expect(memos.arrivedBody("a")).toBe("ほかの端末の内容");
      memos.blurBody("a");
      await idle();
      expect(inList(memos, "a")?.body).toBe("ほかの端末の内容");
    });

    it("届いた後に打ったら、打った本文を残して保存し、離れても届いた本文に戻さない(入力中に届いたときと同じ)", async () => {
      const { memos, getMemo, SAVE_DELAY_MS } = await loadThree();
      memos.focusBody("a");
      memos.applyOutsideChanges({ saved: [writtenAt("a", 1, "ほかの端末の内容")], deleted: [] });
      memos.updateBody("a", "手元の編集");
      await advanceClock(SAVE_DELAY_MS);
      expect(memos.arrivedBody("a")).toBeUndefined();
      memos.blurBody("a");
      await idle();
      expect(inList(memos, "a")?.body).toBe("手元の編集");
      expect((await getMemo("a"))?.body).toBe("手元の編集");
    });

    it("離れてから出すまでに、また届いたら、新しく届いた方を出す", async () => {
      const { memos } = await loadThree();
      memos.focusBody("a");
      memos.applyOutsideChanges({ saved: [writtenAt("a", 1, "前に届いた内容")], deleted: [] });
      memos.blurBody("a");
      memos.applyOutsideChanges({ saved: [writtenAt("a", 1, "後に届いた内容")], deleted: [] });
      await idle();
      expect(inList(memos, "a")?.body).toBe("後に届いた内容");
    });
  });

  it("入力中のメモでも、本文のほかは受け取った変更を出し、保存しても戻さない", async () => {
    const { memos, getMemo, helpers, SAVE_DELAY_MS } = await loadThree();
    memos.updateBody("a", "手元の編集");
    const changed = {
      ...writtenAt("a", 1),
      trashedAt: 9,
      categoryId: "c1",
      images: [memoImage("i1")],
    };
    await helpers.saveMemoSent(changed);
    memos.applyOutsideChanges({ saved: [changed], deleted: [] });
    expect(memos.trashed).toEqual([{ ...changed, body: "手元の編集", updatedAt: NOW }]);

    await advanceClock(SAVE_DELAY_MS);
    expect(await getMemo("a")).toEqual({ ...changed, body: "手元の編集", updatedAt: NOW });
  });

  it("入力中のメモがほかで削除されたら、一覧から外し、編集は保存しない", async () => {
    const { memos, getMemo, SAVE_DELAY_MS } = await loadThree();
    memos.updateBody("a", "手元の編集");
    memos.applyOutsideChanges({ saved: [], deleted: ["a"] });
    expect(ids(memos.list)).toEqual(["c", "b"]);

    await advanceClock(SAVE_DELAY_MS);
    expect(await getMemo("a")).toEqual(writtenAt("a", 1));
  });

  it("ゴミ箱に入れた・戻したメモは、ゴミ箱と全てのメモの間で移す", async () => {
    const { memos } = await loadThree();
    memos.applyOutsideChanges({ saved: [{ ...writtenAt("b", 2), trashedAt: 5 }], deleted: [] });
    expect(ids(memos.list)).toEqual(["c", "a"]);
    expect(ids(memos.trashed)).toEqual(["b"]);

    memos.applyOutsideChanges({ saved: [writtenAt("b", 2)], deleted: [] });
    expect(ids(memos.list)).toEqual(["c", "b", "a"]);
    expect(memos.trashed).toEqual([]);
  });

  it("取り消しを出しているメモがほかで削除されたら、取り消しを消す", async () => {
    const { memos } = await loadThree();
    memos.moveToTrash("b");
    memos.applyOutsideChanges({ saved: [], deleted: ["b"] });
    expect(memos.justTrashed).toBeNull();
    expect(memos.trashed).toEqual([]);
  });

  it("取り消しを出しているメモがほかでゴミ箱から戻されたら、取り消しを消す(押しても何も起きないため)", async () => {
    const { memos } = await loadThree();
    memos.moveToTrash("b");
    await idle();
    memos.applyOutsideChanges({ saved: [writtenAt("b", 2)], deleted: [] });
    expect(memos.justTrashed).toBeNull();
    expect(ids(memos.list)).toEqual(["c", "b", "a"]);
  });

  it("取り消しを出しているメモが、ほかでゴミ箱の中のまま変わっても、取り消しはそのまま", async () => {
    const { memos } = await loadThree();
    memos.moveToTrash("b");
    await idle();
    memos.applyOutsideChanges({ saved: [{ ...writtenAt("b", 2), trashedAt: 9 }], deleted: [] });
    expect(memos.justTrashed).toBe("b");
  });

  it("ほかのタブからの知らせは、端末から読み直した行を、同じく一覧に出す(知らせより後にこのタブで書いた本文を、戻さない)", async () => {
    const { memos, helpers, SAVE_DELAY_MS } = await loadThree();
    memos.updateBody("a", "後から書いた本文");
    await advanceClock(SAVE_DELAY_MS);
    await helpers.saveMemo(writtenAt("new", 4));
    browser.otherTabs.send({ saved: ["a", "new"], deleted: ["b"] });
    await idle();
    expect(ids(memos.list)).toEqual(["new", "c", "a"]);
    expect(inList(memos, "a")?.body).toBe("後から書いた本文");
  });

  it("サーバから受け取った変更は、同じく一覧に出し、ほかのタブにも知らせる(受け取った番号はタブ同士で共有するため、ほかのタブは自分では受け取らない)", async () => {
    const { memos } = await loadThree();
    const changes = { saved: [writtenAt("new", 4)], deleted: ["b"] };
    await memos.applyReceived(changes, false);
    expect(ids(memos.list)).toEqual(["new", "c", "a"]);
    // 後の1つは、初めて受け取り終えたことの知らせ
    expect(browser.otherTabs.posted).toEqual([
      { saved: ["new"], deleted: ["b"] },
      { saved: [], deleted: [] },
    ]);
  });
});

describe("何ページにも分かれた受け取り(applyReceived・showUnshown)", () => {
  // 受け取った1ページを端末に書き、書いた変更を返す
  async function page(loaded: Awaited<ReturnType<typeof load>>, memos: Memo[], seq: number) {
    return loaded.applyRemoteMemos(
      memos.map((memo) => ({ ...memo, deletedAt: null })),
      seq,
    );
  }

  it("続きがある間は、新しいメモを出さずにほかのタブにだけ知らせ、最後のページの後に1度に出す", async () => {
    const loaded = await loadThree();
    const { memos, watch, flushSync } = loaded;
    const seen = watch(() => ids(memos.list));
    await memos.applyReceived(await page(loaded, [writtenAt("d", 4)], 1), true);
    flushSync();
    expect(browser.otherTabs.posted).toEqual([{ saved: ["d"], deleted: [] }]);

    await memos.applyReceived(await page(loaded, [writtenAt("e", 5)], 2), false);
    flushSync();
    expect(seen).toEqual([
      ["c", "b", "a"],
      ["e", "d", "c", "b", "a"],
    ]);
  });

  it("続きがあっても、もう一覧にあるメモの変更と削除は、すぐ出す(古い一覧の上で直して、ほかの端末の変更を戻さないように)", async () => {
    const loaded = await loadThree();
    const { memos } = loaded;
    const { saved } = await page(loaded, [writtenAt("a", 1, "届いた本文"), writtenAt("d", 4)], 1);
    await memos.applyReceived({ saved, deleted: ["b"] }, true);
    expect(ids(memos.list)).toEqual(["c", "a"]);
    expect(inList(memos, "a")?.body).toBe("届いた本文");

    // ゴミ箱の中のメモも同じ
    const trashed = { ...writtenAt("c", 3, "ゴミ箱に届いた本文"), trashedAt: 5 };
    await memos.applyReceived(await page(loaded, [trashed], 2), true);
    const again = { ...trashed, body: "また届いた本文" };
    await memos.applyReceived(await page(loaded, [again], 3), true);
    expect(memos.trashed).toEqual([again]);
  });

  it("取っておいたメモは、端末から読み直して出す(取っておく間に、ほかのタブで直した本文を戻さず、消したメモを出さない)", async () => {
    const loaded = await loadThree();
    const { memos, helpers, deleteMemo } = loaded;
    await memos.applyReceived(await page(loaded, [writtenAt("d", 4), writtenAt("e", 5)], 1), true);
    await helpers.saveMemo(writtenAt("d", 4, "直した"));
    await deleteMemo("e");
    await memos.showUnshown();
    expect(ids(memos.list)).toEqual(["d", "c", "b", "a"]);
    expect(inList(memos, "d")?.body).toBe("直した");
  });

  it("端末から読めなければ失敗し、次に出す。出し終えたものは、もう出し直さない", async () => {
    const loaded = await loadThree();
    const { memos } = loaded;
    await memos.applyReceived(await page(loaded, [writtenAt("d", 4)], 1), true);
    const transaction = vi
      .spyOn(IDBDatabase.prototype, "transaction")
      .mockImplementationOnce(() => {
        throw new Error("読めない");
      });
    await expect(memos.showUnshown()).rejects.toThrow("読めない");
    expect(ids(memos.list)).toEqual(["c", "b", "a"]);
    await memos.showUnshown();
    expect(ids(memos.list)).toEqual(["d", "c", "b", "a"]);

    // 出し終えたら、もう読み直さない
    await idle();
    transaction.mockClear();
    await memos.showUnshown();
    expect(transaction).not.toHaveBeenCalled();
  });
});

describe("サーバのメモを受け取り終えたか(received)", () => {
  it("端末から読んだときに分かる。続きが残っていれば、まだとする", async () => {
    const { memos, applyRemoteMemos } = await load();
    await applyRemoteMemos([], 1, true);
    await memos.load();
    expect(memos.received).toBe(false);
    await applyRemoteMemos([], 2);
    await memos.load();
    expect(memos.received).toBe(true);
  });

  it("このタブで受け取り終えたら、メモが1つもなくても分かり、画面に伝わり、ほかのタブにも1度だけ知らせる", async () => {
    const { memos, watch, flushSync } = await load();
    await memos.load();
    const seen = watch(() => memos.received);
    const none = { saved: [], deleted: [] };
    await memos.applyReceived(none, true);
    expect(browser.otherTabs.posted).toEqual([]);

    await memos.applyReceived(none, false);
    await memos.applyReceived(none, false);
    flushSync();
    expect(seen).toEqual([false, true]);
    expect(browser.otherTabs.posted).toEqual([none]);
  });

  it("ほかのタブが受け取ったメモを端末から読んでいる間に、このタブの受け取りが終わっても、出し終えるまでは、まだとする", async () => {
    const { memos, applyRemoteMemos, helpers, watch, flushSync } = await load();
    await memos.load();
    await applyRemoteMemos([helpers.remoteMemo("a")], 1);
    browser.otherTabs.send({ saved: ["a"], deleted: [] }, "meep-memos");
    // 端末から読み始めるまで
    await Promise.resolve();
    const seen = watch(() => [memos.received, memos.list.length]);
    await memos.applyReceived({ saved: [], deleted: [] }, false);
    await idle();
    flushSync();
    expect(seen).not.toContainEqual([true, 0]);
    expect(seen.at(-1)).toEqual([true, 1]);
  });

  it("ほかのタブからの知らせが溜まっている間は、どのメモも出し終えるまで、まだとする", async () => {
    const { memos, applyRemoteMemos, helpers, watch, flushSync } = await load();
    await memos.load();
    // 後の知らせのメモを読み終えるより先に、受け取り終えたかを端末で確かめ終える数
    const [first, ...rest] = Array.from({ length: 300 }, (_, i) => `m${i}`);
    await applyRemoteMemos(
      [first, ...rest].map((id) => helpers.remoteMemo(id)),
      1,
    );
    const shown = watch(() => (memos.received ? memos.list.length : null));
    browser.otherTabs.send({ saved: [first], deleted: [] }, "meep-memos");
    // 読み始める前に届くと、1つにまとまる
    await Promise.resolve();
    browser.otherTabs.send({ saved: rest, deleted: [] }, "meep-memos");
    await idle();
    flushSync();
    expect(shown).toEqual([null, 300]);
  });

  it("取っておいたメモを出し終えるまでは、ほかのタブが受け取り終えても、まだとする(一覧に足りないのに、ないと伝えないように)", async () => {
    const { memos, applyRemoteMemos, helpers, watch, flushSync } = await load();
    await memos.load();
    await memos.applyReceived(await applyRemoteMemos([helpers.remoteMemo("a")], 1, true), true);
    await applyRemoteMemos([], 2);
    browser.otherTabs.send({ saved: [], deleted: [] });
    await idle();
    expect(memos.received).toBe(false);

    const seen = watch(() => [memos.received, memos.list.length]);
    await memos.applyReceived({ saved: [], deleted: [] }, false);
    flushSync();
    expect(seen).not.toContainEqual([true, 0]);
    expect(seen.at(-1)).toEqual([true, 1]);
  });

  it("このタブの受け取りは失敗しても、取っておいたメモを出した後、ほかのタブが受け取り終えていれば分かる", async () => {
    const { memos, applyRemoteMemos, helpers } = await load();
    await memos.load();
    await memos.applyReceived(await applyRemoteMemos([helpers.remoteMemo("a")], 1, true), true);
    await applyRemoteMemos([], 2);
    browser.otherTabs.send({ saved: [], deleted: [] });
    await memos.showUnshown();
    await idle();
    expect(memos.received).toBe(true);
  });

  it("端末から読んでいる間に受け取り終えても、読み終えた後に、まだとは戻さない", async () => {
    const { memos } = await load();
    const loading = memos.load();
    await memos.applyReceived({ saved: [], deleted: [] }, false);
    await loading;
    expect(memos.received).toBe(true);
  });

  it("端末から読んでいる間にほかのタブが受け取り終えても、読んだ一覧に足りないなら、まだとする", async () => {
    const written = writeBetweenReads("getAllMemos", ({ applyRemoteMemos }) =>
      applyRemoteMemos([remoteMemo("a")], 2),
    );
    const { memos, applyRemoteMemos } = await load();
    await applyRemoteMemos([], 1, true);
    await memos.load();
    await written();
    expect(memos.list).toEqual([]);
    expect(memos.received).toBe(false);
  });

  it("ほかのタブが受け取り終えたら、変更のない知らせでも分かる", async () => {
    const { memos, applyRemoteMemos } = await load();
    await memos.load();
    browser.otherTabs.send({ saved: [], deleted: [] });
    await idle();
    expect(memos.received).toBe(false);

    await applyRemoteMemos([], 0);
    browser.otherTabs.send({ saved: [], deleted: [] });
    await idle();
    expect(memos.received).toBe(true);

    // 分かった後は、知らせのたびに端末を確かめない
    const transaction = vi.spyOn(IDBDatabase.prototype, "transaction");
    browser.otherTabs.send({ saved: [], deleted: [] });
    await idle();
    expect(transaction).not.toHaveBeenCalled();
  });

  it("端末を読めなくても、エラーを記録するだけにし、次の知らせで確かめ直す", async () => {
    const error = silenceErrors();
    const { memos, applyRemoteMemos } = await load();
    await applyRemoteMemos([], 0);
    const transaction = vi
      .spyOn(IDBDatabase.prototype, "transaction")
      .mockImplementationOnce(() => {
        throw new Error("読めない");
      });
    browser.otherTabs.send({ saved: [], deleted: [] });
    await idle();
    expect(transaction).toHaveBeenCalled();
    expect(error).toHaveBeenCalledOnce();
    expect(memos.received).toBe(false);

    browser.otherTabs.send({ saved: [], deleted: [] });
    await idle();
    expect(memos.received).toBe(true);
  });
});

describe("数千件のメモ", () => {
  // 1件ごとに一覧全体を探す・写すと、この件数では、受け取るのに約0.7秒、消すのに約4秒かかり、その間は画面が止まる。
  // まとめて1度だけたどれば、約0.02秒で終わる(どれも手元の PC)
  const COUNT = 10_000;
  const LIMIT_MS = 0.3 * SECOND_MS;

  // 新しい順に、m0 から COUNT 件
  const many = () =>
    Array.from({ length: COUNT }, (_, i) => memo(`m${i}`, "本文", { createdAt: COUNT - i }));

  function timeOf(act: () => void): number {
    const start = performance.now();
    act();
    return performance.now() - start;
  }

  it("まとめて受け取っても・まとめて消されても、画面を長く止めない", async () => {
    const { memos } = await load();
    const all = many();

    expect(timeOf(() => memos.applyOutsideChanges({ saved: all, deleted: [] }))).toBeLessThan(
      LIMIT_MS,
    );
    expect(ids(memos.list)).toEqual(ids(all));

    const [kept, ...deleted] = ids(all);
    expect(timeOf(() => memos.applyOutsideChanges({ saved: [], deleted }))).toBeLessThan(LIMIT_MS);
    expect(ids(memos.list)).toEqual([kept]);
  });

  // 1件ごとに一覧を探すと約0.2秒、写しもすると約0.5秒、まとめて1度だけたどれば約0.02秒(手元の PC)。
  // 書き込みに時間がかかるため、入れるメモは少なくし、一覧を長くする(かかる時間は、2つの件数の積で決まる)
  it("カテゴリのメモをまとめてゴミ箱に入れても、画面を長く止めない", async () => {
    const LISTED = 30_000;
    const TRASHED = 700;
    const { memos } = await load();
    const listed = Array.from({ length: LISTED }, (_, i) =>
      memo(`m${i}`, "本文", {
        createdAt: LISTED - i,
        categoryId: i < LISTED - TRASHED ? "c2" : "c1",
      }),
    );
    memos.applyOutsideChanges({ saved: listed, deleted: [] });
    expect(timeOf(() => memos.trashMemosIn("c1", CATEGORIES))).toBeLessThan(0.1 * SECOND_MS);
    expect(ids(memos.trashed)).toEqual(ids(listed.slice(-TRASHED)));
    // 書き込みを、次のテストに残さない
    await idle();
  });
});

describe("画面に伝わる", () => {
  it("一覧の変化(書く・編集・ゴミ箱に入れる・戻す・消す・受け取る)が、画面に伝わる", async () => {
    const { memos, watch, flushSync } = await load();
    const seen = watch(() => memos.list.map((memo) => memo.body).join(","));
    const added = memos.add("1");
    flushSync();
    memos.updateBody(added.id, "2");
    flushSync();
    memos.applyOutsideChanges({ saved: [writtenAt("x", 0)], deleted: [] });
    flushSync();
    memos.moveToTrash(added.id);
    flushSync();
    memos.restore(added.id);
    flushSync();
    memos.deleteForever(added.id);
    flushSync();
    expect(seen).toEqual(["", "1", "2", "2,x", "x", "2,x", "x"]);
  });

  it("ほかからの変更を出した回数(arrivals)が、変更と一緒に画面に伝わる。ここでの変更では増えない", async () => {
    const { memos, watch, flushSync } = await load();
    const seen = watch(() => [memos.arrivals, memos.list.length]);
    const added = memos.add("1");
    flushSync();
    memos.applyOutsideChanges({ saved: [writtenAt("x", 0)], deleted: [] });
    flushSync();
    memos.moveToTrash(added.id);
    flushSync();
    expect(seen).toEqual([
      [0, 0],
      [0, 1],
      [1, 2],
      [1, 1],
    ]);
  });

  it("本文の欄を選んでいる間に届いた本文が、画面に伝わる(カードが、取り消しの履歴を消すため)", async () => {
    const { memos, watch, flushSync } = await loadThree();
    const seen = watch(() => memos.arrivedBody("a"));
    memos.focusBody("a");
    memos.applyOutsideChanges({ saved: [writtenAt("a", 1, "前に届いた内容")], deleted: [] });
    flushSync();
    memos.applyOutsideChanges({ saved: [writtenAt("a", 1, "後に届いた内容")], deleted: [] });
    flushSync();
    memos.updateBody("a", "手元の編集");
    flushSync();
    expect(seen).toEqual([undefined, "前に届いた内容", "後に届いた内容", undefined]);
  });

  it("受け取った変更がなければ、一覧を作り直さない(一定間隔で受け取るたびに、全てのカードの並びを調べ直さないように)", async () => {
    const { memos, watch, flushSync } = await loadThree();
    const seen = watch(() => memos.list);
    await memos.applyReceived({ saved: [], deleted: [] }, false);
    flushSync();
    expect(seen).toHaveLength(1);
  });

  it("ゴミ箱の変化が、画面に伝わる", async () => {
    const { memos, watch, flushSync } = await loadThree();
    const seen = watch(() => ids(memos.trashed).join(","));
    memos.moveToTrash("b");
    flushSync();
    memos.restore("b");
    flushSync();
    expect(seen).toEqual(["", "b", ""]);
  });

  it("カテゴリのメモの変化(そのカテゴリに書く・ゴミ箱に入れる・受け取る)が、画面に伝わる", async () => {
    const { memos, watch, flushSync } = await load();
    const seen = watch(() =>
      inCategory(memos.list, "c1", CATEGORIES)
        .map((memo) => memo.body)
        .join(","),
    );
    const added = memos.add("1", "c1");
    flushSync();
    memos.applyOutsideChanges({
      saved: [memo("x", "x", { createdAt: 0, categoryId: "c1" })],
      deleted: [],
    });
    flushSync();
    memos.moveToTrash(added.id);
    flushSync();
    expect(seen).toEqual(["", "1", "1,x", "x"]);
  });

  it("取り消しの表示が、画面に伝わる", async () => {
    const { memos, watch, flushSync } = await loadThree();
    const seen = watch(() => memos.justTrashed);
    memos.moveToTrash("b");
    flushSync();
    memos.undoTrash();
    flushSync();
    expect(seen).toEqual([null, "b", null]);
  });
});
