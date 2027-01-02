import { openDB } from "idb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StoredDraft } from "#shared/db";
import { silenceErrors } from "#shared/test/console";
import { testLocks } from "#shared/test/locks";
import { stubBrowser } from "../../test/browser";
import { advanceClock, idle, useFakeClock } from "../../test/clock";
import { attached, imageFile, nameOf, resized } from "../../test/images";
import { resizeImage, type ResizedImage } from "../images/resize";
import type { Draft } from "./draft.svelte";

// 縮める処理は、ブラウザでしか動かないため、終わるときをテストが決める
vi.mock("../images/resize", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../images/resize")>()),
  resizeImage: vi.fn(),
}));

// 書きかけを片付けた後の知らせを受け取る
const tell = vi.fn<(message: string) => void>();

beforeEach(() => {
  // 書き直しを待つ時計を、テストから進める。書いた時刻も、進めた分だけ変わる
  useFakeClock();
});

// タブを1つ開く(状態を持つファイルを読み込み直す)。close で、閉じた・落ちた・読み込み直したことにする(持っていたロックが外れる)
async function openTab() {
  vi.resetModules();
  stubBrowser();
  const closed = Promise.withResolvers<void>();
  vi.stubGlobal("navigator", {
    onLine: true,
    locks: {
      ...testLocks,
      request: (name: string, ...rest: unknown[]) => {
        const callback = rest.pop() as (lock: Lock | null) => unknown;
        return testLocks.request(name, ...rest, (lock: Lock | null) =>
          Promise.race([callback(lock), closed.promise]),
        );
      },
    },
  });
  const tab = {
    ...(await import("./drafts.svelte")),
    ...(await import("./memos.svelte")),
    ...(await import("../categories/categories.svelte")),
    ...(await import("../storage/retry-write")),
    ...(await import("#shared/db")),
    helpers: await import("#shared/test/memos"),
    categoryHelpers: await import("#shared/test/categories"),
  };
  return {
    ...tab,
    async write(categoryId: string | null, body: string): Promise<Draft> {
      const draft = tab.drafts.open(categoryId);
      draft.body = body;
      await advanceClock(1);
      return draft;
    },
    async close() {
      closed.resolve();
      await idle();
    },
  };
}
type Tab = Awaited<ReturnType<typeof openTab>>;

// 書いて閉じたタブを1つ残す
async function abandon(categoryId: string | null, body: string): Promise<void> {
  const tab = await openTab();
  await tab.write(categoryId, body);
  await tab.close();
}

// 次に書き始める書きかけの ID を決める。端末から読むと ID の順に並ぶため、最後に書いたものを後ろに置き、並べ直していることを確かめる
function nextDraftId(n: number): void {
  vi.spyOn(crypto, "randomUUID").mockReturnValueOnce(`${n}-0-0-0-0`);
}

// 書きかけをメモに追加する。書く欄(MemoForm.svelte)と同じ順に呼ぶ
function add({ memos, drafts }: Tab, draft: Draft) {
  memos.add(draft.body, draft.categoryId, draft.attachments.images, {
    onUnsaved: draft.attachments.unsaved,
    id: draft.id,
  });
  drafts.added(draft);
}

// 端末にある書きかけの本文
async function storedBodies({ getDrafts }: Tab): Promise<string[]> {
  return (await getDrafts()).map(({ body }) => body).toSorted();
}

describe("画面を移る", () => {
  it("戻ると、本文と画像の続きから書ける。ほかの画面には出さない", async () => {
    const { drafts } = await openTab();
    for (const [categoryId, name] of [
      [null, "全て"],
      ["c1", "買い物"],
    ] as const) {
      const draft = drafts.open(categoryId);
      expect(draft.blank).toBe(true);
      draft.body = name;
      draft.attachments.restore([{ id: name, ...resized(name) }]);
      drafts.close(draft, tell);
    }
    expect(drafts.open("c2").blank).toBe(true);
    expect(drafts.open(null).body).toBe("全て");
    const draft = drafts.open("c1");
    expect(draft.body).toBe("買い物");
    expect(await Promise.all(draft.attachments.images.map(nameOf))).toEqual(["買い物"]);
  });

  it("空なら捨てる(捨てた後に変わっても、残さない)", async () => {
    const tab = await openTab();
    const draft = tab.drafts.open(null);
    tab.drafts.close(draft, tell);
    draft.body = "捨てた後";
    await idle();
    expect(tab.drafts.open(null).body).toBe("");
    expect(await storedBodies(tab)).toEqual([]);
  });

  it("画像を縮めている途中でも残し、縮め終えたら付けて、端末にも残す", async () => {
    const resizing = Promise.withResolvers<ResizedImage>();
    vi.mocked(resizeImage).mockReturnValueOnce(resizing.promise);
    const { drafts, getDrafts } = await openTab();
    const draft = drafts.open(null);
    void draft.attachments.add([imageFile("a")]);
    await idle();
    drafts.close(draft, tell);
    expect(drafts.open(null)).toBe(draft);
    drafts.close(draft, tell);
    resizing.resolve(resized("a"));
    await idle();
    expect(await Promise.all(draft.attachments.images.map(nameOf))).toEqual(["a"]);
    expect((await getDrafts()).map(({ images }) => images.length)).toEqual([1]);
  });
});

it("ほかの画面にいる間に画像を縮められなければ、戻ったときに、付けられなかったと伝える。もう一度移ったら片付ける", async () => {
  silenceErrors();
  const resizing = Promise.withResolvers<ResizedImage>();
  vi.mocked(resizeImage).mockReturnValueOnce(resizing.promise);
  const { drafts } = await openTab();
  const draft = drafts.open(null);
  void draft.attachments.add([imageFile("a")]);
  await idle();
  drafts.close(draft, tell);
  resizing.reject(new Error("broken"));
  await idle();
  expect(drafts.open(null).attachments.errors).toHaveLength(1);
  drafts.close(draft, tell);
  expect(drafts.open(null).attachments.errors).toEqual([]);
});

it("追加してすぐ画面を移り、書きかけを片付けた後に、画像を端末に保存できなかったと分かったら、そう伝える", async () => {
  const { drafts } = await openTab();
  const draft = drafts.open(null);
  const image = resized("a");
  drafts.close(draft, tell);
  draft.attachments.unsaved([image]);
  expect(tell).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("端末に保存できなかった"));
});

describe("読み込み直す・落ちる", () => {
  it("次に開いた書く欄が、本文と画像の続きを引き取る。ほかのカテゴリの書く欄は引き取らない", async () => {
    const before = await openTab();
    const draft = await before.write("c1", "書きかけ");
    draft.attachments.restore([
      { id: "a", ...resized("a", 30, 20) },
      { id: "b", ...resized("b") },
    ]);
    await idle();
    draft.attachments.remove(1);
    await idle();
    await before.close();

    const { drafts } = await openTab();
    expect(await drafts.claim(null)).toBeUndefined();
    expect(await drafts.claim("c2")).toBeUndefined();
    const claimed = (await drafts.claim("c1"))!;
    expect(claimed.body).toBe("書きかけ");
    const { images } = claimed.attachments;
    expect(await Promise.all(images.map(nameOf))).toEqual(["a"]);
    expect(images[0]).toMatchObject({ width: 30, height: 20, type: "image/webp" });
    expect(await images[0].thumb.text()).toBe("a-thumb");
    // 引き取った後は、このタブのものとして、画面を移っても残る
    drafts.close(claimed, tell);
    expect(drafts.open("c1")).toBe(claimed);
  });

  it("引き取った後に直した内容も、もう一度引き取れる", async () => {
    await abandon(null, "1回目");
    const second = await openTab();
    (await second.drafts.claim(null))!.body = "2回目";
    await idle();
    await second.close();
    const third = await openTab();
    expect((await third.drafts.claim(null))?.body).toBe("2回目");
    expect(await storedBodies(third)).toEqual(["2回目"]);
  });

  it("引き取っただけでは、書いた時刻を変えない(最後に書いたものとして、先に出さないように)", async () => {
    await abandon(null, "書きかけ");
    const tab = await openTab();
    const [{ updatedAt }] = await tab.getDrafts();
    await advanceClock(1_000);
    expect(await tab.drafts.claim(null)).toBeDefined();
    await idle();
    expect((await tab.getDrafts())[0].updatedAt).toBe(updatedAt);
  });

  it("書いた後に空にしたら、端末からも消す", async () => {
    const tab = await openTab();
    const draft = await tab.write(null, "書きかけ");
    expect(await storedBodies(tab)).toEqual(["書きかけ"]);
    draft.body = " \n";
    await idle();
    expect(await storedBodies(tab)).toEqual([]);
  });

  it("空にしたのに消せなかったら、消し直す(読み込み直した後に、消した本文が戻らないように)", async () => {
    silenceErrors();
    const tab = await openTab();
    const draft = await tab.write(null, "書きかけ");
    const recover = tab.helpers.failDeletes();
    draft.body = "";
    await idle();
    recover();
    expect(await storedBodies(tab)).toEqual(["書きかけ"]);
    await advanceClock(tab.RETRY_DELAY_MS);
    expect(await storedBodies(tab)).toEqual([]);
  });

  it("引き取った後に空にしたら、端末からも消す", async () => {
    await abandon(null, "書きかけ");
    const tab = await openTab();
    (await tab.drafts.claim(null))!.body = "";
    await idle();
    expect(await storedBodies(tab)).toEqual([]);
  });

  it("画像だけの書きかけから画像を外したら、画像の中身も端末から消す", async () => {
    const { drafts, getDrafts, getImage } = await openTab();
    const draft = drafts.open(null);
    draft.attachments.restore([{ id: "a", ...resized("a") }]);
    await idle();
    expect(await getImage("a", "large")).toBeDefined();
    draft.attachments.remove(0);
    await idle();
    expect(await getDrafts()).toEqual([]);
    expect(await getImage("a", "large")).toBeUndefined();
  });

  // 端末から中身を消しておき、書き戻されないことで確かめる
  it("本文を打つたびに、もう保存した画像を書き直さない(引き取った後も)", async () => {
    async function loseImage() {
      const db = await openDB("meep");
      await db.delete("images", ["a", "large"]);
      db.close();
    }
    const tab = await openTab();
    const draft = await tab.write(null, "書きかけ");
    draft.attachments.restore([{ id: "a", ...resized("a") }]);
    await idle();
    const large = (await tab.getImage("a", "large"))!;
    // 書きかけの行には、画像の中身を入れない(行は、打つたびに書くため)
    const { width, height, type } = resized("a");
    expect((await tab.getDrafts())[0].images).toEqual([{ id: "a", width, height, type }]);
    await loseImage();
    draft.body = "打った";
    await idle();
    expect(await tab.getImage("a", "large")).toBeUndefined();

    const db = await openDB("meep");
    await db.put("images", {
      id: "a",
      kind: "large",
      bytes: await large.arrayBuffer(),
      type: large.type,
    });
    db.close();
    await tab.close();
    const next = await openTab();
    const claimed = (await next.drafts.claim(null))!;
    expect(claimed.attachments.images).toHaveLength(1);
    await loseImage();
    claimed.body = "また打った";
    await idle();
    expect(await next.getImage("a", "large")).toBeUndefined();
  });

  it("書きかけを保存している間に付けた画像を、書けなかったら、書き直して残す(先の保存で、もう残したことにしない)", async () => {
    silenceErrors();
    const tab = await openTab();
    const draft = await tab.write(null, "書きかけ");
    const first = resized("a");
    const reading = Promise.withResolvers<ArrayBuffer>();
    first.large.arrayBuffer = () => reading.promise;
    draft.attachments.restore([{ id: "a", ...first }]);
    await idle();
    const second = resized("b");
    // 一緒に書くときも、1枚だけで書くときも読めない
    vi.spyOn(second.large, "arrayBuffer")
      .mockRejectedValueOnce(new Error("unreadable"))
      .mockRejectedValueOnce(new Error("unreadable"));
    draft.attachments.restore([{ id: "b", ...second }]);
    await idle();
    reading.resolve(new ArrayBuffer(1));
    await idle();
    expect((await tab.getDrafts())[0].images).toMatchObject([{ id: "a" }]);
    await advanceClock(tab.RETRY_DELAY_MS);
    expect((await tab.getDrafts())[0].images).toMatchObject([{ id: "a" }, { id: "b" }]);
    expect(await tab.getImage("b", "large")).toBeDefined();
  });

  it("引き取っている間に、書く欄が消えてまたできても、後の書く欄が受け取る", async () => {
    await abandon(null, "書きかけ");
    const { drafts } = await openTab();
    const first = drafts.claim(null);
    const second = drafts.claim(null);
    expect((await second)?.body).toBe("書きかけ");
    expect(await second).toBe(await first);
  });

  it("書けなくても、画像の中身も一緒に書き直して残す", async () => {
    silenceErrors();
    const tab = await openTab();
    const freeSpace = tab.helpers.failWrites();
    const draft = tab.drafts.open(null);
    draft.body = "書きかけ";
    draft.attachments.restore([{ id: "a", ...resized("a") }]);
    await idle();
    expect(await storedBodies(tab)).toEqual([]);
    freeSpace();
    await advanceClock(tab.RETRY_DELAY_MS);
    await tab.close();
    const next = await openTab();
    const claimed = (await next.drafts.claim(null))!;
    expect(claimed.body).toBe("書きかけ");
    expect(await Promise.all(claimed.attachments.images.map(nameOf))).toEqual(["a"]);
  });

  it("画像の中身が端末から欠けていても、本文とほかの画像は引き取る", async () => {
    const tab = await openTab();
    const draft = await tab.write(null, "書きかけ");
    draft.attachments.restore([
      { id: "a", ...resized("a") },
      { id: "b", ...resized("b") },
    ]);
    await idle();
    await tab.close();
    const db = await openDB("meep");
    await db.delete("images", ["a", "thumb"]);
    db.close();
    const claimed = (await (await openTab()).drafts.claim(null))!;
    expect(claimed.body).toBe("書きかけ");
    expect(await Promise.all(claimed.attachments.images.map(nameOf))).toEqual(["b"]);
  });

  it("端末から読めなければ、引き取らずに、空の書く欄のままにする", async () => {
    silenceErrors();
    await abandon(null, "書きかけ");
    const { drafts } = await openTab();
    vi.spyOn(IDBObjectStore.prototype, "getAll").mockImplementation(() => {
      throw new DOMException("Failed", "UnknownError");
    });
    expect(await drafts.claim(null)).toBeUndefined();
  });
});

describe("端末に入らない画像があるとき", () => {
  // 画像(ids)を付けて「書きかけ」と書き、そのうち failing だけが端末に入らないタブ
  async function tabShortOfRoom(ids: string[], failing: string[]) {
    silenceErrors();
    const tab = await openTab();
    const makeRoom = tab.helpers.failImageWrites(...failing);
    const draft = await tab.write(null, "画像の前");
    draft.attachments.restore(ids.map((id) => attached(id)));
    draft.body = "書きかけ";
    await idle();
    return { tab, draft, makeRoom };
  }
  const notSaved = (position: number) =>
    `${position}枚目の画像: 端末に保存できていません。端末の空き容量を確認してください。`;

  // 画像を読み終えるのを待つ getDrafts を使わず、端末の書きかけをじかに読む
  async function readRaw(): Promise<StoredDraft[]> {
    const db = await openDB("meep");
    const rows = (await db.getAll("meta")) as StoredDraft[];
    db.close();
    return rows.filter((row) => typeof row === "object" && "owner" in row);
  }

  it("本文と、入る画像を残し、入らない画像だけを伝える。画像は書く欄に出したままにする", async () => {
    const { tab, draft } = await tabShortOfRoom(["a", "b", "c"], ["b"]);
    expect(await tab.getDrafts()).toMatchObject([
      { body: "書きかけ", images: [{ id: "a" }, { id: "c" }] },
    ]);
    expect(await nameOf({ large: (await tab.getImage("c", "large"))! })).toBe("c");
    expect(draft.attachments.errors).toEqual([notSaved(2)]);
    expect(draft.attachments.images.map(({ id }) => id)).toEqual(["a", "b", "c"]);
  });

  it("続けて打った本文は、入らない画像を読み終えるのを待たずに残し、知らせは増やさない", async () => {
    const { tab, draft } = await tabShortOfRoom(["a"], ["a"]);
    const reading = Promise.withResolvers<ArrayBuffer>();
    const [{ large }] = draft.attachments.images;
    large.arrayBuffer = () => reading.promise;
    draft.body = "続き";
    await idle();
    expect(await readRaw()).toMatchObject([{ body: "続き" }]);
    reading.resolve(new ArrayBuffer(1));
    await idle();
    expect(await storedBodies(tab)).toEqual(["続き"]);
    expect(draft.attachments.errors).toEqual([notSaved(1)]);
  });

  it.each(["書き直しで", "次に打ったときに"])(
    "空きができたら、%s画像も残し、知らせを消す",
    async (when) => {
      const { tab, draft, makeRoom } = await tabShortOfRoom(["a", "b"], ["a"]);
      const failing = vi.fn<(failing: boolean) => void>();
      (await import("../storage/edit-locks")).onFailedWritesChanged(failing);
      makeRoom();
      if (when === "次に打ったときに") {
        draft.body = "続き";
        await idle();
      } else await advanceClock(tab.RETRY_DELAY_MS);
      expect(await tab.getDrafts()).toMatchObject([
        { body: draft.body, images: [{ id: "a" }, { id: "b" }] },
      ]);
      expect(await nameOf({ large: (await tab.getImage("a", "large"))! })).toBe("a");
      expect(draft.attachments.errors).toEqual([]);
      expect(failing).toHaveBeenLastCalledWith(false);
    },
  );

  it("入らない画像があっても、後から付けた、入る画像は残す", async () => {
    const { tab, draft } = await tabShortOfRoom(["a"], ["a"]);
    draft.attachments.restore([attached("b")]);
    await idle();
    expect((await tab.getDrafts())[0].images).toMatchObject([{ id: "b" }]);
    expect(draft.attachments.errors).toEqual([notSaved(1)]);
  });

  it("タブを閉じたら、次のタブは、本文と入った画像だけを引き取る", async () => {
    const { tab } = await tabShortOfRoom(["a", "b"], ["a"]);
    await tab.close();
    const claimed = (await (await openTab()).drafts.claim(null))!;
    expect(claimed.body).toBe("書きかけ");
    expect(await Promise.all(claimed.attachments.images.map(nameOf))).toEqual(["b"]);
  });

  it("全て書けなければ、画像のせいとは伝えず、書けるようになったら全て残す", async () => {
    silenceErrors();
    const tab = await openTab();
    const makeRoom = tab.helpers.failWrites();
    const draft = await tab.write(null, "書きかけ");
    draft.attachments.restore([attached("a")]);
    await idle();
    expect(draft.attachments.errors).toEqual([]);
    makeRoom();
    await advanceClock(tab.RETRY_DELAY_MS);
    expect(await tab.getDrafts()).toMatchObject([{ body: "書きかけ", images: [{ id: "a" }] }]);
  });

  // 画像(ids)を付け、1枚目だけを書こうとしているところで止める(一緒には書けなかった後)。
  // fail で、その書き込みを失敗させる。その後は書ける
  async function whileTryingFirst(ids: string[]) {
    silenceErrors();
    const tab = await openTab();
    const draft = await tab.write(null, "書きかけ");
    const images = ids.map((id) => attached(id));
    const reading = Promise.withResolvers<ArrayBuffer>();
    vi.spyOn(images[0].large, "arrayBuffer")
      .mockRejectedValueOnce(new Error("unreadable"))
      .mockReturnValueOnce(reading.promise);
    draft.attachments.restore(images);
    await idle();
    const fail = async () => {
      reading.reject(new Error("unreadable"));
      await idle();
    };
    return { tab, draft, images, fail };
  }

  it("画像を1枚ずつ試している間に外した画像は、端末に残さない", async () => {
    const { tab, draft, fail } = await whileTryingFirst(["a", "b"]);
    draft.attachments.remove(1);
    await fail();
    expect(await tab.getDrafts()).toMatchObject([{ body: "書きかけ" }]);
    expect(await tab.getImage("b", "large")).toBeUndefined();
  });

  it("画像を1枚ずつ試している間に追加したら、書きかけを作り直さない", async () => {
    const { tab, draft, fail } = await whileTryingFirst(["a", "b"]);
    add(tab, draft);
    await fail();
    expect(await tab.getDrafts()).toEqual([]);
    expect((await tab.getAllMemos()).map(({ body }) => body)).toEqual(["書きかけ"]);
  });

  it("画像を一緒に書いている間に空にしたら、書きかけを作り直さない", async () => {
    silenceErrors();
    const tab = await openTab();
    const draft = await tab.write(null, "書きかけ");
    const image = attached("a");
    const reading = Promise.withResolvers<ArrayBuffer>();
    image.large.arrayBuffer = () => reading.promise;
    draft.attachments.restore([image]);
    await idle();
    draft.body = "";
    draft.attachments.remove(0);
    reading.reject(new Error("unreadable"));
    await idle();
    expect(await tab.getDrafts()).toEqual([]);
    expect(await tab.getImage("a", "large")).toBeUndefined();
  });

  it("1枚ずつ試している間に次の保存が始まったら、残りの画像は、次の保存だけが試す", async () => {
    const { draft, images, fail } = await whileTryingFirst(["a", "b"]);
    const read = vi.spyOn(images[1].large, "arrayBuffer");
    await advanceClock(1);
    draft.body = "続き";
    await idle();
    await fail();
    expect(read).toHaveBeenCalledTimes(1);
    expect(draft.attachments.errors).toEqual([]);
  });

  it("打ち続けていても、入らない画像の後ろの、入る画像を残し、入らない画像だけを伝える", async () => {
    silenceErrors();
    const tab = await openTab();
    const draft = await tab.write(null, "画像の前");
    const [a, b] = [attached("a"), attached("b")];
    // a を読み終える(読めない)前に、いつも次の文字を打つ
    const unreadable = new Error("unreadable");
    let reading: PromiseWithResolvers<ArrayBuffer>[] = [];
    const read = vi.spyOn(a.large, "arrayBuffer").mockImplementation(() => {
      const started = Promise.withResolvers<ArrayBuffer>();
      reading.push(started);
      return started.promise;
    });
    draft.attachments.restore([a, b]);
    await idle();
    for (const body of ["1", "12", "123", "1234", "12345"]) {
      const earlier = reading;
      reading = [];
      await advanceClock(1);
      draft.body = body;
      await idle();
      for (const { reject } of earlier) reject(unreadable);
      await idle();
    }
    expect(reading).not.toEqual([]);
    expect(await readRaw()).toMatchObject([{ images: [{ id: "b" }] }]);
    expect(draft.attachments.errors).toEqual([notSaved(1)]);
    // 読み終えるのを待つ後のテストを、止めない
    read.mockRejectedValue(unreadable);
    for (const { reject } of reading) reject(unreadable);
    await idle();
  });

  it("1枚ずつ試している間に始まった次の保存が、画像ごと書けたら、保存できていない知らせを消す", async () => {
    const { tab, draft, fail } = await whileTryingFirst(["a"]);
    draft.body = "続き";
    await idle();
    await fail();
    expect(await tab.getDrafts()).toMatchObject([{ body: "続き", images: [{ id: "a" }] }]);
    expect(draft.attachments.errors).toEqual([]);
  });

  it("もう残した画像を、重なった後の保存が書けなくても、保存できていないとは伝えない", async () => {
    const { tab, draft, makeRoom } = await tabShortOfRoom(["a"], ["a"]);
    makeRoom();
    // 2つの保存が1枚ずつ試し、先の方だけが書ける
    const failed = tab.helpers.failImageWritesAfterFirst("a");
    draft.body = "続き";
    await Promise.resolve();
    draft.body = "続きの続き";
    await idle();
    expect(failed()).toBe(true);
    expect(await tab.getDrafts()).toMatchObject([{ body: "続きの続き", images: [{ id: "a" }] }]);
    expect(draft.attachments.errors).toEqual([]);
  });

  it("ほかの画像を試している間に、その画像を外して打った本文も、書き直しを待たずに残す", async () => {
    const { tab, draft, makeRoom } = await tabShortOfRoom(["a", "b"], ["a", "b"]);
    makeRoom();
    const reading = Promise.withResolvers<ArrayBuffer>();
    draft.attachments.images[1].large.arrayBuffer = () => reading.promise;
    draft.body = "続き";
    await idle();
    draft.attachments.remove(1);
    draft.body = "続きの続き";
    await idle();
    reading.resolve(new ArrayBuffer(1));
    await idle();
    expect(await tab.getDrafts()).toMatchObject([{ body: "続きの続き", images: [{ id: "a" }] }]);
    expect(await tab.getImage("b", "large")).toBeUndefined();
  });

  it("何枚も入らなければ、全て試してから、1度にまとめて伝える", async () => {
    silenceErrors();
    const tab = await openTab();
    const { watch } = await import("../../test/watch.svelte");
    tab.helpers.failImageWrites("a", "b");
    const draft = tab.drafts.open(null);
    const seen = watch(() => draft.attachments.errors);
    draft.attachments.restore([attached("a"), attached("b")]);
    await idle();
    expect(seen.filter((errors) => errors.length > 0)).toEqual([
      ["1・2枚目の画像: 端末に保存できていません。端末の空き容量を確認してください。"],
    ]);
  });

  it("残した本文を、入らない画像だけを残して消したら、端末からも消す", async () => {
    const { tab, draft } = await tabShortOfRoom(["a"], ["a"]);
    draft.body = "";
    await idle();
    expect(await tab.getDrafts()).toEqual([]);
    expect(draft.attachments.images).toHaveLength(1);
  });

  it("本文のない書きかけの画像が入らなければ、そう伝えて、空の書きかけは残さず、空きができたら残す", async () => {
    silenceErrors();
    await abandon(null, "前からある書きかけ");
    const tab = await openTab();
    const makeRoom = tab.helpers.failImageWrites("a");
    const draft = tab.drafts.open(null);
    draft.attachments.restore([attached("a")]);
    await idle();
    expect(draft.attachments.errors).toEqual([notSaved(1)]);
    expect(await storedBodies(tab)).toEqual(["前からある書きかけ"]);
    makeRoom();
    await advanceClock(tab.RETRY_DELAY_MS);
    expect(await storedBodies(tab)).toEqual(["", "前からある書きかけ"]);
    expect(await tab.getImage("a", "large")).toBeDefined();
  });

  it("画像のない書きかけを書けなければ、少し置くまで書き直さない", async () => {
    const error = silenceErrors();
    const tab = await openTab();
    tab.helpers.failWrites();
    await tab.write(null, "書きかけ");
    await idle();
    expect(error).toHaveBeenCalledTimes(1);
  });
});

describe("タブが2つ以上あるとき", () => {
  it("先に書き始めたものでも、最後に直したものから引き取る", async () => {
    const first = await openTab();
    nextDraftId(2);
    const draft = await first.write(null, "先に書き始めた");
    const second = await openTab();
    nextDraftId(1);
    await second.write(null, "後から書いた");
    draft.body = "最後に直した";
    await advanceClock(1);
    await first.close();
    await second.close();
    expect((await (await openTab()).drafts.claim(null))?.body).toBe("最後に直した");
  });

  it("開いているほかのタブの書きかけは引き取らず、それぞれの内容を残す", async () => {
    const first = await openTab();
    await first.write(null, "1つ目");
    const second = await openTab();
    expect(await second.drafts.claim(null)).toBeUndefined();
    await second.write(null, "2つ目");
    expect(await storedBodies(second)).toEqual(["1つ目", "2つ目"]);
    expect(first.drafts.open(null).body).toBe("1つ目");
  });

  it("閉じたタブのものが2つ以上あれば、最後に書いたものから1つずつ引き取る", async () => {
    for (const [i, body] of ["前", "後"].entries()) {
      const tab = await openTab();
      nextDraftId(i);
      await tab.write(null, body);
      await tab.close();
    }
    const { drafts } = await openTab();
    for (const body of ["後", "前"]) {
      const claimed = (await drafts.claim(null))!;
      expect(claimed.body).toBe(body);
      drafts.added(claimed);
    }
    expect(await drafts.claim(null)).toBeUndefined();
  });

  it("2つのタブが同時に引き取ろうとしても、片方だけが引き取る", async () => {
    await abandon(null, "書きかけ");
    const first = await openTab();
    const second = await openTab();
    const claimed = await Promise.all([first.drafts.claim(null), second.drafts.claim(null)]);
    expect(claimed.map((draft) => draft?.body).filter(Boolean)).toEqual(["書きかけ"]);
  });

  it("2つのタブを同時に読み込み直しても、それぞれが1つずつ引き取る", async () => {
    await abandon(null, "前");
    await abandon(null, "後");
    const first = await openTab();
    const second = await openTab();
    const claimed = await Promise.all([first.drafts.claim(null), second.drafts.claim(null)]);
    expect(claimed.map((draft) => draft?.body).toSorted()).toEqual(["前", "後"].toSorted());
  });
});

describe("追加する", () => {
  it("書きかけは消え、読み込み直しても戻らない。続けて書いたものは、別の書きかけになる", async () => {
    const tab = await openTab();
    const draft = await tab.write(null, "追加した");
    add(tab, draft);
    await idle();
    expect(draft.blank).toBe(true);
    expect(await storedBodies(tab)).toEqual([]);
    draft.body = "次";
    await idle();
    await tab.close();
    const next = await openTab();
    expect((await next.getAllMemos()).map(({ body }) => body)).toEqual(["追加した"]);
    const claimed = (await next.drafts.claim(null))!;
    expect(claimed.body).toBe("次");
    next.drafts.added(claimed);
    expect(await next.drafts.claim(null)).toBeUndefined();
  });

  it("メモを書けないまま閉じたら、書きかけに戻る", async () => {
    silenceErrors();
    const tab = await openTab();
    const draft = await tab.write(null, "追加した");
    const freeSpace = tab.helpers.failWrites();
    add(tab, draft);
    await idle();
    await tab.close();
    freeSpace();
    const next = await openTab();
    expect(await next.getAllMemos()).toEqual([]);
    expect((await next.drafts.claim(null))?.body).toBe("追加した");
  });

  // 画像 a を付けた書きかけを、端末に残す
  async function writeWithImage(tab: Tab, body: string): Promise<Draft> {
    const draft = await tab.write(null, body);
    draft.attachments.restore([attached("a")]);
    await idle();
    return draft;
  }

  describe.each(["", "追加した"])("画像を付けて保存した書きかけ(本文「%s」)", (body) => {
    it("端末に書けない間に追加しても、画像はメモに付いたままで、書けるようになったら一緒に残り、送信待ちに積む", async () => {
      silenceErrors();
      const tab = await openTab();
      const draft = await writeWithImage(tab, body);
      const freeSpace = tab.helpers.failWrites();
      add(tab, draft);
      await idle();
      expect(draft.attachments.errors).toEqual([]);
      expect(tab.memos.list.map(({ images }) => images.map(({ id }) => id))).toEqual([["a"]]);
      freeSpace();
      await advanceClock(tab.RETRY_DELAY_MS);
      const [memo] = await tab.getAllMemos();
      expect(memo).toMatchObject({ body, images: [{ id: "a" }] });
      expect(await nameOf({ large: (await tab.getImage("a", "large"))! })).toBe("a");
      expect(await tab.getDrafts()).toEqual([]);
      expect(await tab.getOutbox()).toEqual(
        expect.arrayContaining([
          tab.helpers.entry("a", "put", "images"),
          tab.helpers.entry(memo.id, "patch"),
        ]),
      );
    });

    it("端末に書けないまま、追加した後に閉じたら、画像ごと書きかけに戻る", async () => {
      silenceErrors();
      const tab = await openTab();
      const draft = await writeWithImage(tab, body);
      const freeSpace = tab.helpers.failWrites();
      add(tab, draft);
      await idle();
      await tab.close();
      freeSpace();
      const next = await openTab();
      expect(await next.getAllMemos()).toEqual([]);
      const claimed = (await next.drafts.claim(null))!;
      expect(claimed.body).toBe(body);
      expect(await Promise.all(claimed.attachments.images.map(nameOf))).toEqual(["a"]);
    });
  });

  it("画像を書きかけと一緒に保存できていなければ、追加したときに保存する", async () => {
    silenceErrors();
    const tab = await openTab();
    const freeSpace = tab.helpers.failWrites();
    const draft = await writeWithImage(tab, "追加した");
    freeSpace();
    add(tab, draft);
    await idle();
    expect((await tab.getAllMemos())[0].images).toMatchObject([{ id: "a" }]);
    expect(await nameOf({ large: (await tab.getImage("a", "large"))! })).toBe("a");
    expect(await tab.getOutbox()).toHaveLength(2);
  });

  it("入らない画像があるまま追加したら、メモには本文と入る画像だけを付けて伝え、書きかけは残さない", async () => {
    silenceErrors();
    const tab = await openTab();
    tab.helpers.failImageWrites("a");
    const draft = await tab.write(null, "追加した");
    draft.attachments.restore([attached("a"), attached("b")]);
    await idle();
    add(tab, draft);
    await idle();
    await advanceClock(tab.RETRY_DELAY_MS);
    expect(await tab.getAllMemos()).toMatchObject([{ body: "追加した", images: [{ id: "b" }] }]);
    expect(await tab.getDrafts()).toEqual([]);
    expect(draft.attachments.errors).toEqual([
      "画像: 端末に保存できなかったため、添付できませんでした。端末の空き容量を確認してください。",
    ]);
  });

  it("書きかけの書き直しを待っている間に追加したら、書き直さない(次に書いたものが、2つの書きかけにならないように)", async () => {
    silenceErrors();
    const tab = await openTab();
    const freeSpace = tab.helpers.failWrites();
    const draft = await tab.write(null, "追加した");
    expect(await storedBodies(tab)).toEqual([]);
    freeSpace();
    add(tab, draft);
    draft.body = "次";
    await idle();
    await advanceClock(tab.RETRY_DELAY_MS);
    expect((await tab.getAllMemos()).map(({ body }) => body)).toEqual(["追加した"]);
    expect(await storedBodies(tab)).toEqual(["次"]);
  });
});

it("メモを書けないまま完全に消したら、書きかけにも戻らない", async () => {
  silenceErrors();
  const tab = await openTab();
  const draft = await tab.write(null, "消すメモ");
  const freeSpace = tab.helpers.failWrites();
  const { id } = tab.memos.add(draft.body, null, [], { id: draft.id });
  tab.drafts.added(draft);
  await idle();
  tab.memos.moveToTrash(id);
  await idle();
  tab.memos.deleteForever(id);
  await idle();
  freeSpace();
  await advanceClock(tab.RETRY_DELAY_MS);
  expect(await storedBodies(tab)).toEqual([]);
});

describe("カテゴリが消えたとき", () => {
  it("その書きかけは、ほかのカテゴリではなく全てのメモに出し、全てのメモの書きかけも残す(最後に書いたものを先に出す)", async () => {
    const tab = await openTab();
    const { drafts, categories, categoryHelpers } = tab;
    await categories.load();
    categories.applyReceived({ saved: [categoryHelpers.category("c1")], deleted: [] });
    await tab.write(null, "全てのメモ");
    await tab.write("c1", "買い物");
    expect(drafts.open(null).body).toBe("全てのメモ");
    categories.applyReceived({ saved: [], deleted: ["c1"] });
    expect(drafts.open("c2").body).toBe("");
    const moved = drafts.open(null);
    expect(moved.body).toBe("買い物");
    moved.body = "買い物の続き";
    await idle();
    // もうないカテゴリのままにしない(次に読み込み直したときに、カテゴリを読み終えるまで出せなくなるため)
    expect((await tab.getDrafts()).map(({ categoryId }) => categoryId)).toEqual([null, null]);
    expect(await storedBodies(tab)).toEqual(["全てのメモ", "買い物の続き"].toSorted());
    drafts.added(moved);
    drafts.close(moved, tell);
    expect(drafts.open(null).body).toBe("全てのメモ");
  });

  it("全てのメモを開いている間に消えたら、このタブの書きかけも引き取る", async () => {
    const tab = await openTab();
    const { drafts, categories, categoryHelpers } = tab;
    await categories.load();
    categories.applyReceived({ saved: [categoryHelpers.category("c1")], deleted: [] });
    const draft = await tab.write("c1", "買い物");
    expect(await drafts.claim(null)).toBeUndefined();
    categories.applyReceived({ saved: [], deleted: ["c1"] });
    expect(await drafts.claim(null)).toBe(draft);
  });

  it("全てのメモを開いている間に消えたら、移ってきたものだけを引き取る(前からあった全てのメモの書きかけは、次に開いたときに出す)", async () => {
    await abandon("c1", "買い物");
    await advanceClock(1);
    await abandon(null, "全てのメモ");
    const { drafts, categories, write } = await openTab();
    await write(null, "このタブの全てのメモ");
    await categories.load();
    expect(await drafts.claim(null, { moved: true })).toBeUndefined();
    categories.applyReceived({ saved: [], deleted: [] });
    const claimed = (await drafts.claim(null, { moved: true }))!;
    expect(claimed.body).toBe("買い物");
    expect(await drafts.claim(null, { moved: true })).toBeUndefined();
  });

  it("閉じている間に消えても、全てのメモの書く欄が引き取る。まだ届いていないだけかもしれない間は、引き取らない", async () => {
    await abandon("c1", "買い物");
    const { drafts, categories, getDrafts } = await openTab();
    await categories.load();
    expect(await drafts.claim(null)).toBeUndefined();
    categories.applyReceived({ saved: [], deleted: [] });
    const claimed = (await drafts.claim(null))!;
    expect(claimed.body).toBe("買い物");
    // もうないカテゴリのままにしない(上の「その書きかけは」と同じ)
    claimed.body = "買い物の続き";
    await idle();
    expect((await getDrafts()).map(({ categoryId }) => categoryId)).toEqual([null]);
  });
});
