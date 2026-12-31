import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_CATEGORY_NAME_LENGTH, type Category } from "#shared/category";
import { category, remoteCategory } from "#shared/test/categories";
import { silenceErrors } from "#shared/test/console";
import { memo } from "#shared/test/memo";
import { UUID } from "#shared/test/uuid";
import { stubBrowser, type Browser } from "../../test/browser";
import { idle, useFakeClock, advanceClock } from "../../test/clock";
import { whenReadingAll } from "../../test/when-reading-all";
import { writeBetweenReads } from "../../test/write-between-reads";
import { SIGN_OUT_WAIT_MS } from "../storage/edit-locks";

// 作った・変えた時刻(Date.now)。偽の時計で、この時刻から始める
const NOW = 1_000_000;

let browser: Browser;

type Categories = (typeof import("./categories.svelte"))["categories"];

beforeEach(() => {
  useFakeClock(NOW);
  // categories.svelte.ts は、カテゴリの一覧をファイルの中に持つため、テストごとに読み込み直す
  vi.resetModules();
});

// ブラウザの仕組みを置いてから、カテゴリ・メモの状態と、それが使う補助を読み込む(読み込み直した同じものを使うため、まとめて読み込む)
async function load() {
  browser = stubBrowser();
  return {
    ...(await import("./categories.svelte")),
    ...(await import("../memos/memos.svelte")),
    ...(await import("../storage/retry-write")),
    ...(await import("#shared/take-up-just-typed")),
    ...(await import("#shared/db")),
    ...(await import("../../test/watch.svelte")),
    helpers: await import("#shared/test/memos"),
    categoryHelpers: await import("#shared/test/categories"),
  };
}

function ids(list: readonly { id: string }[]): string[] {
  return list.map(({ id }) => id);
}

// 3つのカテゴリを、端末に送り終えた状態で置き、読み込む(並び順は a・b・c)
async function loadThree() {
  const loaded = await load();
  for (const [position, id] of ["a", "b", "c"].entries())
    await loaded.categoryHelpers.saveCategorySent(category(id, id, { position }));
  await loaded.categories.load();
  return loaded;
}

describe("読み込みと並び", () => {
  it("ないと言えるカテゴリが増えうるたびに(読み終えた・初めて受け取った・消えた)、変わったと画面に伝える。足しただけでは伝えない", async () => {
    const { categories, categoryHelpers, watch, flushSync } = await load();
    const seen = watch(() => categories.missingRevision);
    const changes = () => {
      flushSync();
      return seen.length - 1;
    };
    await categories.load();
    expect(changes()).toBe(1);
    categories.applyReceived({ saved: [categoryHelpers.category("a")], deleted: [] });
    expect(changes()).toBe(2);
    categories.applyReceived({ saved: [categoryHelpers.category("b")], deleted: [] });
    expect(changes()).toBe(2);
    categories.applyReceived({ saved: [], deleted: ["a"] });
    expect(changes()).toBe(3);
    categories.applyOutsideChanges({ saved: [], deleted: ["never listed"] });
    expect(changes()).toBe(4);
  });

  it("端末のカテゴリを、並び順の番号の小さい順に並べる", async () => {
    const { categories, categoryHelpers } = await load();
    await categoryHelpers.saveCategory(category("x", "x", { position: 2 }));
    await categoryHelpers.saveCategory(category("y", "y", { position: 0 }));
    await categoryHelpers.saveCategory(category("z", "z", { position: 1 }));
    await categories.load();
    expect(ids(categories.list)).toEqual(["y", "z", "x"]);
  });

  it("並び順の番号が同じなら作った時刻の順、それも同じなら ID の順に並べる", async () => {
    const { categories } = await load();
    categories.applyOutsideChanges({
      saved: [
        category("b", "b", { position: 0, createdAt: 2 }),
        category("c", "c", { position: 0, createdAt: 1 }),
        category("a", "a", { position: 0, createdAt: 2 }),
      ],
      deleted: [],
    });
    expect(ids(categories.list)).toEqual(["c", "a", "b"]);
  });

  it("読み込む前に足したカテゴリは残し、端末にあっても重ねない", async () => {
    const { categories, categoryHelpers } = await load();
    const added = categories.add("先に足した");
    await idle();
    await categoryHelpers.saveCategory(category("x", "x", { position: 5 }));

    await categories.load();
    expect(ids(categories.list)).toEqual([added?.id, "x"]);
  });

  it("読み終えたかは、カテゴリが並ぶのと同時に立ち、画面に伝わる", async () => {
    const { categories, categoryHelpers, watch, flushSync } = await load();
    await categoryHelpers.saveCategory(category("x", "x"));
    const seen = watch(() => [categories.loaded, categories.list.length]);
    await categories.load();
    flushSync();
    expect(seen).toEqual([
      [false, 0],
      [true, 1],
    ]);
  });

  it("端末にサーバから受け取った番号があれば、ないカテゴリは、読み終えたときに、ないと言え、画面に伝わる", async () => {
    const { categories, applyRemoteCategories, watch, flushSync } = await load();
    await applyRemoteCategories([], 3);
    const seen = watch(() => categories.missing("none"));
    await categories.load();
    flushSync();
    expect(seen).toEqual([false, true]);
  });

  it("カテゴリを作ったことがないアカウントで、受け取った番号が 0 のままでも、受け取ったことがあれば、ないカテゴリは、ないと言える", async () => {
    const { categories, applyRemoteCategories } = await load();
    await applyRemoteCategories([], 0);
    await categories.load();
    expect(categories.missing("none")).toBe(true);
  });

  it("新しい端末では、サーバから受け取るまで、ないカテゴリも、ないとは言わない(ほかの端末で作り、まだ届いていないかもしれない)", async () => {
    const { categories, watch, flushSync } = await load();
    const seen = watch(() => categories.missing("none"));
    await categories.load();
    flushSync();
    expect(seen.at(-1)).toBe(false);
    categories.applyReceived({ saved: [], deleted: [] });
    flushSync();
    expect(seen.at(-1)).toBe(true);
  });

  it("ほかのタブが受け取ったカテゴリを端末から読んでいる間に、このタブの受け取りが終わっても、読んでいるカテゴリを、ないとは言わない", async () => {
    const { categories, applyRemoteCategories, watch, flushSync } = await load();
    await categories.load();
    await applyRemoteCategories([remoteCategory("a")], 1);
    browser.otherTabs.send({ saved: ["a"], deleted: [] }, "meep-categories");
    // 端末から読み始めるまで
    await Promise.resolve();
    const seen = watch(() => [categories.missing("a"), categories.missing("none")]);
    categories.applyReceived({ saved: [], deleted: [] });
    flushSync();
    expect(seen).toEqual([[false, false]]);

    await idle();
    flushSync();
    expect(seen.some(([a]) => a)).toBe(false);
    expect(seen.at(-1)).toEqual([false, true]);
  });

  it("端末から読んでいる間に受け取り終えても、読み終えた後に、まだとは戻さない", async () => {
    const { categories } = await load();
    const loading = categories.load();
    categories.applyReceived({ saved: [], deleted: [] });
    await loading;
    expect(categories.missing("none")).toBe(true);
  });

  it("端末から読んでいる間にほかのタブが初めて受け取っても、読んだ一覧に足りないカテゴリを、ないとは言わない", async () => {
    const written = writeBetweenReads("getAllCategories", ({ applyRemoteCategories }) =>
      applyRemoteCategories([remoteCategory("a")], 1),
    );
    const { categories } = await load();
    await categories.load();
    await written();
    expect(categories.list).toEqual([]);
    expect(categories.missing("a")).toBe(false);
  });

  it("受け取る前でも、このタブで消えたと分かったカテゴリ(自分で消した・ほかで消された)は、ないと言う", async () => {
    const { categories } = await loadThree();
    categories.remove("a");
    categories.applyOutsideChanges({ saved: [], deleted: ["b"] });
    expect(categories.missing("a")).toBe(true);
    expect(categories.missing("b")).toBe(true);
    expect(categories.missing("c")).toBe(false);
  });

  it("ID でカテゴリを取り出す。ないカテゴリは undefined", async () => {
    const { categories } = await loadThree();
    expect(categories.get("b")).toEqual(category("b", "b", { position: 1 }));
    expect(categories.get("none")).toBeUndefined();
  });
});

describe("足す", () => {
  it("並びの一番下に足し、すぐ保存して送信待ちに積み、ほかのタブに知らせる", async () => {
    const { categories, getCategory, getOutbox, helpers } = await loadThree();
    const added = categories.add("買い物");
    const expected: Category = {
      id: expect.stringMatching(UUID),
      name: "買い物",
      position: 3,
      createdAt: NOW,
      updatedAt: NOW,
    };
    expect(added).toEqual(expected);
    expect(ids(categories.list)).toEqual(["a", "b", "c", added?.id]);
    // 端末に書き込み終えてから知らせる(知らせを受けたタブは、端末から読み直すため)
    expect(browser.otherTabs.posted).toEqual([]);

    await idle();
    expect(await getCategory(added!.id)).toEqual(added);
    expect(await getOutbox()).toEqual([helpers.entry(added!.id, "put", "categories")]);
    expect(browser.otherTabs.posted).toEqual([{ saved: [added!.id], deleted: [] }]);
  });

  it("初めてのカテゴリの並び順の番号は 0", async () => {
    const { categories } = await load();
    expect(categories.add("最初")?.position).toBe(0);
  });

  it("並び順の番号は、今の一番大きい番号に1を足す(間が空いていても詰めない)", async () => {
    const { categories } = await load();
    categories.applyOutsideChanges({ saved: [category("x", "x", { position: 7 })], deleted: [] });
    expect(categories.add("次")?.position).toBe(8);
  });

  it("名前の前後の空白・改行を取り除いて保存する(取り除いた後の長さで確かめる)", async () => {
    const { categories } = await load();
    expect(categories.add(" \n買い物　")?.name).toBe("買い物");
    expect(categories.add(` ${"あ".repeat(MAX_CATEGORY_NAME_LENGTH)} `)?.name).toBe(
      "あ".repeat(MAX_CATEGORY_NAME_LENGTH),
    );
  });

  // 名前の決まりの細かい所は、shared/category.test.ts で確かめる
  it("認めない名前(空白・改行だけ等)なら、足さずに undefined を返す", async () => {
    const { categories, getOutbox } = await load();
    expect(categories.add(" \n　")).toBeUndefined();
    expect(categories.list).toEqual([]);
    await idle();
    expect(await getOutbox()).toEqual([]);
  });
});

describe("名前を変える", () => {
  it("名前と変えた時刻を変え、すぐ保存して送信待ちに積み、ほかのタブに知らせる(並びは変えない)", async () => {
    const { categories, getCategory, getOutbox, helpers } = await loadThree();
    expect(categories.rename("b", "新しい名前")).toBe(true);
    const renamed = category("b", "新しい名前", { position: 1, updatedAt: NOW });
    expect(categories.list).toEqual([
      category("a", "a", { position: 0 }),
      renamed,
      category("c", "c", { position: 2 }),
    ]);

    await idle();
    expect(await getCategory("b")).toEqual(renamed);
    expect(await getOutbox()).toEqual([helpers.entry("b", "put", "categories")]);
    expect(browser.otherTabs.posted).toEqual([{ saved: ["b"], deleted: [] }]);
  });

  it("保存し終える前に画面がなくなっても、次に開いたときに、その名前で出て、送信待ちに積む。ほかのタブにも知らせる", async () => {
    const { categories, helpers } = await loadThree();
    silenceErrors();
    // 名前だけを先に残す書き込みは、見送られる(保存が終わらなかったことになる)
    helpers.failNextWrite();
    categories.rename("b", "新しい名前");
    await idle();

    vi.resetModules();
    const next = await load();
    await next.categories.load();
    const renamed = category("b", "新しい名前", { position: 1, updatedAt: NOW });
    expect(next.categories.get("b")).toEqual(renamed);
    expect(await next.getCategory("b")).toEqual(renamed);
    expect(await next.getOutbox()).toEqual([next.helpers.entry("b", "put", "categories")]);
    expect(browser.otherTabs.posted).toEqual([{ saved: ["b"], deleted: [] }]);
  });

  it("閉じたタブが残した名前を、頼まれたときに一覧に出し(takeUpUnsaved)、ほかのタブにも知らせる", async () => {
    const { categories, keepUnsaved } = await loadThree();
    keepUnsaved({ store: "categories", id: "b", text: "新しい名前", updatedAt: NOW });
    await categories.takeUpUnsaved();
    expect(categories.get("b")?.name).toBe("新しい名前");
    expect(browser.otherTabs.posted).toEqual([{ saved: ["b"], deleted: [] }]);
  });

  it("読み終える前に、同じカテゴリを受け取って一覧に出していても、残した名前を出す", async () => {
    const { categories, categoryHelpers, keepUnsaved } = await load();
    await categoryHelpers.saveCategorySent(category("b"));
    keepUnsaved({ store: "categories", id: "b", text: "残した名前", updatedAt: NOW });
    categories.applyReceived({ saved: [category("b")], deleted: [] });
    await categories.load();
    expect(categories.get("b")?.name).toBe("残した名前");
  });

  it("時間がたっていれば、読み込んだときには重ねない(ほかの端末で変えているかもしれないため)", async () => {
    const { categories, categoryHelpers, keepUnsaved, JUST_TYPED_MS } = await load();
    await categoryHelpers.saveCategorySent(category("b"));
    const updatedAt = NOW - JUST_TYPED_MS;
    keepUnsaved({ store: "categories", id: "b", text: "前に残した名前", updatedAt });
    await categories.load();
    expect(categories.get("b")?.name).toBe("b");
  });

  it("端末に保存できなければ、ほかのタブに知らせない", async () => {
    const { categories, getCategory, helpers } = await loadThree();
    silenceErrors();
    helpers.failNextWrite();
    categories.rename("b", "新しい名前");
    await idle();
    expect(await getCategory("b")).toEqual(category("b", "b", { position: 1 }));
    expect(browser.otherTabs.posted).toEqual([]);
  });

  it("名前の前後の空白・改行を取り除いて保存する", async () => {
    const { categories } = await loadThree();
    categories.rename("b", "  新しい名前\n");
    expect(categories.get("b")?.name).toBe("新しい名前");
  });

  it("認めない名前(上限を超える等)なら、何もしない", async () => {
    const { categories, getOutbox } = await loadThree();
    expect(categories.rename("b", "あ".repeat(MAX_CATEGORY_NAME_LENGTH + 1))).toBe(false);
    expect(categories.get("b")?.name).toBe("b");
    await idle();
    expect(await getOutbox()).toEqual([]);
  });

  it("前後の空白を取り除くと今と同じ名前なら、何もしない(変えた時刻も変えず、保存も送信もしない)", async () => {
    const { categories, getOutbox } = await loadThree();
    expect(categories.rename("b", "  b ")).toBe(false);
    expect(categories.get("b")).toEqual(category("b", "b", { position: 1 }));
    await idle();
    expect(await getOutbox()).toEqual([]);
    expect(browser.otherTabs.posted).toEqual([]);
  });

  it("ないカテゴリなら、何もしない", async () => {
    const { categories, getOutbox } = await loadThree();
    expect(categories.rename("none", "名前")).toBe(false);
    await idle();
    expect(await getOutbox()).toEqual([]);
    expect(ids(categories.list)).toEqual(["a", "b", "c"]);
  });
});

describe("消す", () => {
  it("中のメモをゴミ箱に入れてから、カテゴリを並びと端末から消し、送信待ちに積み、ほかのタブに知らせる", async () => {
    const { categories, memos, getCategory, getOutbox, helpers } = await loadThree();
    await helpers.saveMemoSent(memo("m1", "m1", { categoryId: "b" }));
    await helpers.saveMemoSent(memo("m2", "m2", { categoryId: "c" }));
    await memos.load();

    categories.remove("b");
    expect(ids(categories.list)).toEqual(["a", "c"]);
    expect(ids(memos.trashed)).toEqual(["m1"]);
    expect(ids(memos.list)).toEqual(["m2"]);
    // 端末に書き込み終えてから知らせる(知らせを受けたタブは、端末から読み直すため)
    expect(browser.otherTabs.posted).toEqual([]);

    await idle();
    expect(await getCategory("b")).toBeUndefined();
    expect(await getOutbox()).toEqual([
      helpers.entry("b", "delete", "categories"),
      helpers.entry("m1", "patch"),
    ]);
    expect(browser.otherTabs.posted).toContainEqual({ saved: [], deleted: ["b"] });
  });

  it.each([
    ["消している最中", false],
    ["消し終えた後", true],
  ])(
    "%sに、それより前に始まった受け取り・読み直しが同じカテゴリを届けても、一覧に戻さない(端末とサーバでは消えているため)",
    async (_, written) => {
      const { categories, getCategory } = await loadThree();
      categories.remove("b");
      if (written) await idle();
      categories.applyOutsideChanges({ saved: [category("b", "b", { position: 1 })], deleted: [] });
      expect(ids(categories.list)).toEqual(["a", "c"]);
      await idle();
      expect(await getCategory("b")).toBeUndefined();
    },
  );

  it("端末から消せなければ、ほかのタブに知らせない(知らせを受けたタブが、端末に残っているカテゴリを画面から外さないように)", async () => {
    const { categories, getCategory, helpers } = await loadThree();
    silenceErrors();
    helpers.failNextWrite();
    categories.remove("b");
    await idle();
    expect(await getCategory("b")).toEqual(category("b", "b", { position: 1 }));
    expect(browser.otherTabs.posted).toEqual([]);
  });

  it("ないカテゴリなら、何もしない", async () => {
    const { categories, getOutbox } = await loadThree();
    categories.remove("none");
    await idle();
    expect(await getOutbox()).toEqual([]);
    expect(ids(categories.list)).toEqual(["a", "b", "c"]);
  });
});

describe("端末に書けなかったとき", () => {
  it("足したカテゴリは、少し置いて書き直し、書けたら、ほかのタブに知らせる(読み込み直しても失わないように)", async () => {
    const { categories, getCategory, getOutbox, helpers, RETRY_DELAY_MS } = await loadThree();
    silenceErrors();
    helpers.failNextWrite();
    const added = categories.add("買い物")!;
    await idle();
    expect(await getCategory(added.id)).toBeUndefined();

    await advanceClock(RETRY_DELAY_MS);
    expect(await getCategory(added.id)).toEqual(added);
    expect(await getOutbox()).toEqual([helpers.entry(added.id, "put", "categories")]);
    expect(browser.otherTabs.posted).toEqual([{ saved: [added.id], deleted: [] }]);
  });

  it("書き直しを待っている間に名前を変え直したら、後の名前だけを書く(前の名前の書き直しで戻さない)", async () => {
    const { categories, getCategory, helpers, RETRY_DELAY_MS } = await loadThree();
    silenceErrors();
    const freeSpace = helpers.failWrites();
    categories.rename("b", "書けなかった名前");
    await idle();
    freeSpace();
    categories.rename("b", "後の名前");
    await advanceClock(RETRY_DELAY_MS);
    expect(await getCategory("b")).toEqual(
      category("b", "後の名前", { position: 1, updatedAt: NOW }),
    );
  });

  it("書き直すまでに受け取った行には、手元の名前を重ねて書き直す(受け取ったほかの項目を、古い行で戻さない)", async () => {
    const { categories, getCategory, getOutbox, helpers, RETRY_DELAY_MS } = await loadThree();
    silenceErrors();
    helpers.failNextWrite();
    categories.rename("b", "書けなかった名前");
    await idle();
    const received = category("b", "ほかの端末の名前", { position: 4, updatedAt: 5 });
    categories.applyOutsideChanges({ saved: [received], deleted: [] });
    const merged = category("b", "書けなかった名前", { position: 4, updatedAt: NOW });
    expect(categories.get("b")).toEqual(merged);

    await advanceClock(RETRY_DELAY_MS);
    expect(await getCategory("b")).toEqual(merged);
    expect(await getOutbox()).toEqual([helpers.entry("b", "put", "categories")]);
  });

  it("足してすぐ名前を変えたら、変えた名前で書き、残した名前は捨てる", async () => {
    const { categories, getCategory, getUnsaved } = await loadThree();
    const added = categories.add("足した名前")!;
    categories.rename(added.id, "変えた名前");
    await idle();
    expect((await getCategory(added.id))?.name).toBe("変えた名前");
    expect(await getUnsaved()).toEqual([]);
  });

  it("足したカテゴリを書けず、書き直す前に名前を変えても、新しいカテゴリとして書く", async () => {
    const { categories, getCategory, helpers } = await loadThree();
    silenceErrors();
    helpers.failNextWrite();
    const added = categories.add("書けなかった名前")!;
    await idle();
    categories.rename(added.id, "後の名前");
    await idle();
    expect(await getCategory(added.id)).toEqual({ ...added, name: "後の名前" });
    expect(ids(categories.list)).toContain(added.id);
  });

  it("書き直すまでに、ほかで消されたカテゴリは、書き直さない(消されたカテゴリを戻さないように)", async () => {
    const { categories, getCategory, helpers, categoryHelpers, RETRY_DELAY_MS } = await loadThree();
    silenceErrors();
    helpers.failNextWrite();
    categories.rename("b", "書けなかった名前");
    await idle();
    await categoryHelpers.removeCategory("b");
    categories.applyOutsideChanges({ saved: [], deleted: ["b"] });

    await advanceClock(RETRY_DELAY_MS);
    expect(await getCategory("b")).toBeUndefined();
  });

  it("消したカテゴリは、少し置いて消し直し、消せたら、ほかのタブに知らせる", async () => {
    const { categories, getCategory, getOutbox, helpers, RETRY_DELAY_MS } = await loadThree();
    silenceErrors();
    helpers.failNextWrite();
    categories.remove("b");
    await idle();
    expect(await getCategory("b")).toBeDefined();

    await advanceClock(RETRY_DELAY_MS);
    expect(await getCategory("b")).toBeUndefined();
    expect(await getOutbox()).toEqual([helpers.entry("b", "delete", "categories")]);
    expect(browser.otherTabs.posted).toEqual([{ saved: [], deleted: ["b"] }]);
  });

  it("消し直すまでに、ほかで戻されたカテゴリは、消さない", async () => {
    const { categories, getCategory, helpers, RETRY_DELAY_MS } = await loadThree();
    silenceErrors();
    helpers.failNextWrite();
    categories.remove("b");
    await idle();
    categories.applyOutsideChanges({ saved: [category("b", "b", { position: 1 })], deleted: [] });

    await advanceClock(RETRY_DELAY_MS);
    expect(await getCategory("b")).toBeDefined();
    expect(ids(categories.list)).toEqual(["a", "b", "c"]);
  });

  it.each([
    ["足す", (c: Categories) => c.add("書けないカテゴリ")!.id],
    ["名前を変える", (c: Categories) => (c.rename("b", "書けない名前"), "b")],
    ["消す", (c: Categories) => (c.remove("b"), "b")],
  ])(
    "書けないままなら、全てのタブの保存を待つ処理(サインアウト)が、書けていないものとして数える(%s)",
    async (_, change) => {
      const { categories, memos, helpers } = await loadThree();
      silenceErrors();
      helpers.failWrites();
      const id = change(categories);
      await idle();

      let failedWrites: string[] | undefined;
      void memos.saveAllTabs().then((ids) => (failedWrites = ids));
      await advanceClock(SIGN_OUT_WAIT_MS);
      expect(failedWrites).toEqual([id]);
    },
  );
});

describe("受け取った変更(applyOutsideChanges)", () => {
  it("保存されたカテゴリは足すか置き換え、削除されたカテゴリは外す。端末には保存せず、ほかのタブにも知らせない(知らせが行き来しないように)", async () => {
    const { categories, getOutbox } = await loadThree();
    categories.applyOutsideChanges({
      saved: [
        category("x", "x", { position: 9 }),
        category("a", "名前が変わった", { position: 0 }),
      ],
      deleted: ["b"],
    });
    expect(categories.list.map(({ name }) => name)).toEqual(["名前が変わった", "c", "x"]);
    await idle();
    expect(await getOutbox()).toEqual([]);
    expect(browser.otherTabs.posted).toEqual([]);
  });

  it("ほかで削除されたカテゴリは、それより前に始まった受け取り・読み直しが届けても、一覧に戻さない", async () => {
    const { categories } = await loadThree();
    categories.applyOutsideChanges({ saved: [], deleted: ["b"] });
    categories.applyOutsideChanges({ saved: [category("b", "b", { position: 1 })], deleted: [] });
    expect(ids(categories.list)).toEqual(["a", "c"]);
  });

  it("ほかのタブからの知らせは、端末から読み直した行を、同じく出し、もう端末にないカテゴリは外す", async () => {
    const { categories, categoryHelpers, applyRemoteCategories, deleteCategory } =
      await loadThree();
    await applyRemoteCategories([], 0);
    await categoryHelpers.saveCategory(category("x", "x", { position: 9 }));
    await deleteCategory("c");
    browser.otherTabs.send({ saved: ["x", "c"], deleted: ["a"] });
    await idle();
    expect(ids(categories.list)).toEqual(["b", "x"]);
  });

  it("サーバから受け取った変更は、同じく出し、ほかのタブにも知らせる(受け取った番号はタブ同士で共有するため、ほかのタブは自分では受け取らない)", async () => {
    const { categories } = await loadThree();
    const changes = { saved: [category("x", "x", { position: 9 })], deleted: ["a"] };
    categories.applyReceived(changes);
    expect(ids(categories.list)).toEqual(["b", "c", "x"]);
    expect(browser.otherTabs.posted).toEqual([{ saved: ["x"], deleted: ["a"] }]);
  });
});

describe("ほかでの削除・受け取りと重なったとき", () => {
  it("読み込んでいる間に消されて一覧に戻ったカテゴリは、名前を変えても端末に書き戻さず、一覧から外す", async () => {
    const { categories, getCategory, getOutbox, applyRemoteCategories, helpers, categoryHelpers } =
      await load();
    await applyRemoteCategories([], 0);
    await categoryHelpers.saveCategorySent(category("b"));
    let deleting: Promise<unknown> | undefined;
    whenReadingAll("categories", () => {
      deleting = categoryHelpers.removeCategory("b");
      categories.applyOutsideChanges({ saved: [], deleted: ["b"] });
    });
    await categories.load();
    await deleting;
    expect(ids(categories.list)).toEqual(["b"]);

    categories.rename("b", "新しい名前");
    await idle();
    expect(await getCategory("b")).toBeUndefined();
    expect(await getOutbox()).toEqual([helpers.entry("b", "delete", "categories")]);
    expect(categories.list).toEqual([]);
  });

  it("消されたと知らされる前に名前を変えて、端末にないと分かったら、消えたカテゴリとして扱う(中の書きかけを、全てのメモに出せるように)", async () => {
    const { categories, applyRemoteCategories, categoryHelpers } = await loadThree();
    await applyRemoteCategories([], 0);
    await categoryHelpers.removeCategory("b");
    const before = categories.missingRevision;
    categories.rename("b", "新しい名前");
    await idle();
    expect(categories.missing("b")).toBe(true);
    expect(categories.missingRevision).not.toBe(before);
  });

  it("名前を書き込んでいる最中に受け取った行は、手元の名前のまま出す", async () => {
    const { categories, getCategory } = await loadThree();
    categories.rename("b", "新しい名前");
    categories.applyOutsideChanges({ saved: [category("b", "b", { position: 1 })], deleted: [] });
    expect(categories.get("b")?.name).toBe("新しい名前");
    await idle();
    expect(await getCategory("b")).toEqual(
      category("b", "新しい名前", { position: 1, updatedAt: NOW }),
    );
  });

  it("名前を書き込み終えた後に受け取った行は、受け取った名前で出す", async () => {
    const { categories } = await loadThree();
    categories.rename("b", "新しい名前");
    await idle();
    categories.applyOutsideChanges({
      saved: [category("b", "ほかの端末の名前", { position: 1 })],
      deleted: [],
    });
    expect(categories.get("b")?.name).toBe("ほかの端末の名前");
  });
});

describe("画面に伝わる", () => {
  it("並びの変化(足す・名前を変える・受け取る・消す)が、画面に伝わる", async () => {
    const { categories, watch, flushSync } = await load();
    const seen = watch(() => categories.list.map(({ name }) => name).join(","));
    const added = categories.add("1");
    flushSync();
    categories.rename(added!.id, "2");
    flushSync();
    categories.applyOutsideChanges({ saved: [category("x", "x", { position: 5 })], deleted: [] });
    flushSync();
    categories.remove(added!.id);
    flushSync();
    expect(seen).toEqual(["", "1", "2", "2,x", "x"]);
  });
});
