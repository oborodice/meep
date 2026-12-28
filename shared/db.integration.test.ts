import { deleteDB, openDB, type IDBPDatabase } from "idb";
import { describe, expect, it, vi } from "vitest";
import { MEMO_FIELDS, type MemoField } from "./api";
import {
  DB_NAME,
  applyRemoteMemos,
  applyRemoteCategories,
  deleteCategory,
  deleteDatabase,
  deleteMemo,
  getAllCategories,
  getAllMemos,
  getCategory,
  getDrafts,
  getImage,
  getMemo,
  getMemosByIds,
  getOutbox,
  getSeq,
  getUnsaved,
  hasReceived,
  keepUnsaved,
  onQueued,
  onWriteFailed,
  onYielded,
  putCategory,
  putDraft,
  putImage,
  putMemo,
  putReceivedImage,
  reopenAfterYielding,
  removeOutboxEntry,
  requeueImages,
  takeUpUnsaved,
  type StoredDraft,
} from "./db";
import {
  category,
  deletedCategory,
  remoteCategory,
  removeCategory,
  saveCategory,
} from "./test/categories";
import {
  deletedMemo,
  entry,
  failNextWrite,
  failWrites,
  markAllSent,
  memo,
  remoteMemo,
  removeMemo,
  saveMemo,
  saveMemoSent,
} from "./test/memos";
import { images, saveImage } from "./test/images";
import { at } from "./test/time";
import { memoImage } from "./test/memo";
import { silenceErrors } from "./test/console";

// 中身を読むのに時間がかかる画像(本物のブラウザでは、読み終えるのは後のタスクになる)
function slowImages(id: string): Record<"large" | "thumb", Blob> {
  const slow = images(id);
  for (const blob of Object.values(slow)) {
    const read = blob.arrayBuffer.bind(blob);
    blob.arrayBuffer = () => new Promise((resolve) => setTimeout(() => resolve(read()), 10));
  }
  return slow;
}

// 送信待ちを全部、送り終えたことにする
async function clearOutbox(): Promise<void> {
  for (const entry of await getOutbox()) await removeOutboxEntry(entry);
}

describe("ID で読む(getMemosByIds)", () => {
  it("その ID のメモを読み、端末にないものは除く", async () => {
    await saveMemo(memo("a"));
    await saveMemo(memo("b"));
    expect(await getMemosByIds(["b", "x", "a"])).toEqual([memo("b"), memo("a")]);
  });
});

// 引き取る・タブごとに分ける等は、drafts の結合テストで確かめている
describe("書きかけ(同じ ID のメモを書くと消える)", () => {
  const draft = (id: string): StoredDraft => ({
    id,
    owner: "t",
    categoryId: null,
    body: "書きかけ",
    images: [memoImage(`${id}-i`)],
    updatedAt: 1,
  });
  const saveDraft = (id: string) =>
    putDraft(draft(id), [{ ...memoImage(`${id}-i`), ...images(`${id}-i`) }]);

  it("新しいメモを保存すると、同じ ID の書きかけだけを、付けた画像と一緒に消す", async () => {
    await saveDraft("a");
    await saveDraft("b");
    await saveMemo(memo("a"));
    expect(await getDrafts()).toEqual([draft("b")]);
    expect(await getImage("a-i", "large")).toBeUndefined();
    expect(await (await getImage("b-i", "large"))?.text()).toBe("b-i-large");
  });

  it("メモを保存できなければ、書きかけも残す", async () => {
    silenceErrors();
    await saveDraft("a");
    failNextWrite();
    expect(await putMemo(memo("a"))).toEqual({ kind: "failed" });
    expect(await getMemo("a")).toBeUndefined();
    expect(await getDrafts()).toEqual([draft("a")]);
    expect(await getImage("a-i", "large")).toBeDefined();
  });

  it("画像を読んでいる間にメモを保存しても、書きかけは戻らない(呼んだ順に書く)", async () => {
    const saving = putDraft(draft("a"), [{ ...memoImage("a-i"), ...slowImages("a-i") }]);
    await saveMemo(memo("a"));
    expect(await saving).toBe(true);
    expect(await getDrafts()).toEqual([]);
  });

  it("ほかの画像を読んでいる間に書きかけを保存しても、後からの読み書きは、その画像も待つ", async () => {
    void putImage("i", slowImages("i"));
    void putDraft(draft("a"), []);
    expect(await getImage("i", "large")).toBeDefined();
  });

  it("中身を読めない画像があっても、後からの読み書きは、先に読み始めた画像を待つ", async () => {
    silenceErrors();
    const unreadable = images("j");
    unreadable.large.arrayBuffer = () => Promise.reject(new Error("unreadable"));
    void putImage("i", slowImages("i"));
    void putImage("j", unreadable);
    expect(await getImage("i", "large")).toBeDefined();
  });

  it("書きかけの画像の中身を読めなくても、書けなかったと知らせ、その後の読み書きは止まらない", async () => {
    silenceErrors();
    const unreadable = images("i");
    unreadable.large.arrayBuffer = () => Promise.reject(new Error("unreadable"));
    const saving = putDraft(draft("a"), [{ ...memoImage("i"), ...unreadable }]);
    await expect(saving).resolves.toBe(false);
    await expect(putMemo(memo("a"))).resolves.toEqual({ kind: "written", memo: memo("a") });
  });

  it("外した画像は、端末から消す", async () => {
    await saveDraft("a");
    await putDraft({ ...draft("a"), images: [] }, []);
    expect(await getImage("a-i", "thumb")).toBeUndefined();
  });

  it("送信待ちには積まず、サーバから受け取った番号とも混ざらない", async () => {
    await saveDraft("a");
    await applyRemoteMemos([], 3);
    expect(await getOutbox()).toEqual([]);
    expect(await getSeq("memos")).toBe(3);
    expect(await getDrafts()).toEqual([draft("a")]);
  });
});

describe("書き込みと送信待ち", () => {
  it("保存すると、メモと送信待ち(patch)が両方残る", async () => {
    await saveMemo(memo("a"));
    expect(await getMemo("a")).toEqual(memo("a"));
    expect(await getOutbox()).toEqual([entry("a", "patch")]);
  });

  it("消すと、メモが消え、送信待ちは delete になる", async () => {
    await saveMemo(memo("a"));
    await removeMemo("a");
    expect(await getMemo("a")).toBeUndefined();
    expect(await getOutbox()).toEqual([entry("a", "delete")]);
  });

  it("同じメモを何度編集しても、送信待ちは1件のまま。積むたびに印(token)が変わる", async () => {
    await saveMemo(memo("a", "1回目"));
    const [first] = await getOutbox();
    await saveMemo(memo("a", "2回目"));

    expect(await getMemo("a")).toEqual(memo("a", "2回目"));
    expect(await getOutbox()).toEqual([entry("a", "patch")]);
    const [second] = await getOutbox();
    expect(second.token).not.toBe(first.token);
  });

  it("積んだ時刻を覚え、送り終えるまでは、積み直しても最初の時刻のまま(長く送れていないことに気付けるように)", async () => {
    at(100);
    await saveMemo(memo("a", "1回目"));
    at(200);
    await removeMemo("a");
    expect(await getOutbox()).toEqual([{ ...entry("a", "delete"), queuedAt: 100 }]);
  });

  it("送り終えた後に積み直したら、その時刻になる", async () => {
    at(100);
    await saveMemoSent(memo("a", "1回目"));
    at(200);
    await saveMemo(memo("a", "2回目"));
    expect(await getOutbox()).toEqual([{ ...entry("a", "patch"), queuedAt: 200 }]);
  });

  it("書き込みに失敗したら、書く置き場所と一緒に失敗を知らせ、積んだとは知らせない", async () => {
    silenceErrors();
    const failed = vi.fn();
    const queued = vi.fn();
    onWriteFailed(failed);
    onQueued(queued);
    failNextWrite();
    putMemo(memo("a"));
    await vi.waitFor(() => expect(failed).toHaveBeenCalledExactlyOnceWith("memos"));
    expect(queued).not.toHaveBeenCalled();
  });

  it("書き込めたら、失敗は知らせない", async () => {
    const failed = vi.fn();
    onWriteFailed(failed);
    await saveMemo(memo("a"));
    expect(failed).not.toHaveBeenCalled();
  });

  it("積んだと知らせた先が投げても、書き込めた後のため、失敗とは知らせず、書いた行で終わる", async () => {
    silenceErrors();
    const failed = vi.fn();
    onWriteFailed(failed);
    // 知らせる先は外せないため、ほかのテストを巻き込まないよう、投げるのは1回だけ
    let throws = true;
    onQueued(() => {
      if (!throws) return;
      throws = false;
      throw new Error("知らせた先の失敗");
    });
    const later = vi.fn();
    onQueued(later);
    await expect(putMemo(memo("a"))).resolves.toEqual({ kind: "written", memo: memo("a") });
    expect(failed).not.toHaveBeenCalled();
    // 投げた先の後に知らせる先にも、届ける
    expect(later).toHaveBeenCalledOnce();
  });

  it("メモの保存は、書き込み終えて(送る処理に知らせて)から、書いた行で終わる(書き込みの最中かと、書いた行を、使う側が知れるように)", async () => {
    const queued = vi.fn();
    onQueued(queued);
    await expect(putMemo(memo("a"))).resolves.toEqual({ kind: "written", memo: memo("a") });
    expect(queued).toHaveBeenCalledOnce();
  });

  it("変えた項目を渡すと、端末の今の行にその項目だけを重ねて書き、ほかの項目は今の行のまま残す", async () => {
    await saveMemoSent(memo("a", "前", { categoryId: "c1" }));
    const written = memo("a", "直した", { categoryId: "c1" });
    await expect(putMemo(memo("a", "直した", { trashedAt: 5 }), ["body"])).resolves.toEqual({
      kind: "written",
      memo: written,
    });
    expect(await getMemo("a")).toEqual(written);
  });

  it("端末にないメモを、一部の項目だけで保存しても、何も書かず、積まず、失敗とも知らせず、消された後だった(gone)と返す(ほかのタブや受け取りで消された後のため)", async () => {
    const failed = vi.fn();
    const queued = vi.fn();
    onWriteFailed(failed);
    onQueued(queued);
    await expect(putMemo(memo("a", "直した"), ["body"])).resolves.toEqual({ kind: "gone" });
    expect(await getMemo("a")).toBeUndefined();
    expect(await getOutbox()).toEqual([]);
    expect(failed).not.toHaveBeenCalled();
    expect(queued).not.toHaveBeenCalled();
  });

  it("消した後に一部の項目だけで保存しても、消したメモは戻らず、送信待ちの delete も残る", async () => {
    await saveMemo(memo("a"));
    await removeMemo("a");
    await putMemo(memo("a", "直した"), ["body"]);
    expect(await getMemo("a")).toBeUndefined();
    expect(await getOutbox()).toEqual([entry("a", "delete")]);
  });

  it("端末にないメモでも、全部の項目で保存すれば(新しいメモ)、書いて積む", async () => {
    await expect(putMemo(memo("a"), MEMO_FIELDS)).resolves.toEqual({
      kind: "written",
      memo: memo("a"),
    });
    expect(await getMemo("a")).toEqual(memo("a"));
    expect(await getOutbox()).toEqual([entry("a", "patch")]);
  });

  it("メモの保存に失敗しても、投げずに終わる(失敗は、知らせて伝える)", async () => {
    silenceErrors();
    failNextWrite();
    await expect(putMemo(memo("a"))).resolves.toEqual({ kind: "failed" });
  });

  // 呼ぶ側は、書けたときだけほかのタブに知らせる(知らせを受けたタブは、消したものを読み直さずに画面から外すため)
  it("メモの削除・カテゴリの保存と削除は、書けたかを返す。失敗しても投げない", async () => {
    silenceErrors();
    await saveMemo(memo("a"));
    await expect(putCategory(category("c"), true)).resolves.toBe("written");

    failNextWrite();
    await expect(putCategory(category("c"), true)).resolves.toBe("failed");
    failNextWrite();
    await expect(deleteMemo("a")).resolves.toBe(false);
    failNextWrite();
    await expect(deleteCategory("c")).resolves.toBe(false);

    await expect(deleteMemo("a")).resolves.toBe(true);
    await expect(deleteCategory("c")).resolves.toBe(true);
  });

  // 読むと、返事を待つ間に画面がなくなったとき(足してすぐ読み込み直した等)に、残らないため
  it("新しいカテゴリは、何も読まずに書いて積み、送る処理に知らせる", async () => {
    const reads = (["get", "getKey", "getAll"] as const).map((read) =>
      vi.spyOn(IDBObjectStore.prototype, read).mockImplementation(() => {
        throw new Error(`Unexpected ${read}`);
      }),
    );
    const queued = vi.fn();
    onQueued(queued);
    const before = Date.now();
    await expect(putCategory(category("c"), true)).resolves.toBe("written");
    for (const read of reads) read.mockRestore();
    expect(await getCategory("c")).toEqual(category("c"));
    const outbox = await getOutbox();
    expect(outbox).toEqual([entry("c", "put", "categories")]);
    expect(outbox[0].queuedAt).toBeGreaterThanOrEqual(before);
    expect(queued).toHaveBeenCalledOnce();
  });

  it("端末にないカテゴリは、新しいカテゴリでなければ、何も書かず、積まず、消された後だった(gone)と返す(消したカテゴリを戻さず、送信待ちの delete も残す)", async () => {
    const queued = vi.fn();
    await saveCategory(category("c"));
    await removeCategory("c");
    onQueued(queued);
    await expect(putCategory(category("c", "直した"), false)).resolves.toBe("gone");
    expect(await getCategory("c")).toBeUndefined();
    expect(await getOutbox()).toEqual([entry("c", "delete", "categories")]);
    expect(queued).not.toHaveBeenCalled();
  });

  it("端末にあるカテゴリは、新しいカテゴリでなくても書く", async () => {
    await saveCategory(category("c"));
    await expect(putCategory(category("c", "直した"), false)).resolves.toBe("written");
    expect(await getCategory("c")).toEqual(category("c", "直した"));
  });

  it("片方だけ残らない: 途中で失敗したら、メモも送信待ちも残さない", async () => {
    const error = silenceErrors();
    failNextWrite();
    putMemo(memo("a"));
    await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());

    expect(await getAllMemos()).toEqual([]);
    expect(await getOutbox()).toEqual([]);
  });
});

describe("変えた項目(送信待ちの changed)", () => {
  async function changed(): Promise<MemoField[] | undefined> {
    const [entry] = await getOutbox();
    return entry?.op === "patch" ? entry.changed : undefined;
  }

  it("新しいメモは、全部の項目を変えたとする(サーバにまだないため)", async () => {
    await saveMemo(memo("a"));
    expect(await changed()).toEqual(MEMO_FIELDS);
  });

  it("送り終えたメモを直すと、前の内容から変わった項目だけを覚える", async () => {
    await saveMemoSent(memo("a", "前"));
    await saveMemo(memo("a", "前", { trashedAt: 5 }));
    expect(await changed()).toEqual(["trashedAt"]);
  });

  it("送る前に続けて直すと、変わった項目を足し合わせる", async () => {
    await saveMemoSent(memo("a", "前"));
    await saveMemo(memo("a", "直した", { updatedAt: 2 }));
    await saveMemo(memo("a", "直した", { updatedAt: 2, categoryId: "c1" }));
    expect(await changed()).toEqual(["body", "updatedAt", "categoryId"]);
  });

  it("新しいメモを、送る前に直しても、全部の項目のまま", async () => {
    await saveMemo(memo("a", "前"));
    await saveMemo(memo("a", "直した"));
    expect(await changed()).toEqual(MEMO_FIELDS);
  });

  it("画像は、中身で比べる(同じ画像を並べ直しただけの、別の一覧なら変えていない)", async () => {
    await saveMemoSent(memo("a", "a", { images: [memoImage("x")] }));
    await saveMemo(memo("a", "a", { images: [memoImage("x")] }));
    expect(await changed()).toEqual([]);
    await saveMemo(memo("a", "a", { images: [memoImage("x"), memoImage("y")] }));
    expect(await changed()).toEqual(["images"]);
  });
});

describe("受け取った変更の反映(applyRemoteMemos)", () => {
  it("まだ何も受け取っていなければ、番号は0(初めは全件を受け取る)", async () => {
    expect(await getSeq("memos")).toBe(0);
  });

  it("受け取ったことがあるかは、変更がなく番号が 0 のままでも、受け取れば分かる", async () => {
    expect(await hasReceived("memos")).toBe(false);
    await applyRemoteMemos([], 0);
    expect(await hasReceived("memos")).toBe(true);
    expect(await hasReceived("categories")).toBe(false);
  });

  it("初めての受け取りの続きが残っている間は、受け取ったことがあるとしない。一度受け取り終えたら、後の受け取りの途中でも、あるとする", async () => {
    await applyRemoteMemos([remoteMemo("a")], 1, true);
    await applyRemoteMemos([remoteMemo("b")], 2, true);
    expect(await hasReceived("memos")).toBe(false);
    await applyRemoteMemos([remoteMemo("c")], 3, false);
    expect(await hasReceived("memos")).toBe(true);
    await applyRemoteMemos([remoteMemo("d")], 4, true);
    expect(await hasReceived("memos")).toBe(true);
  });

  it("削除されていないメモは保存し、削除されたメモは消す。反映したものを返し、番号を覚える", async () => {
    await saveMemoSent(memo("gone"));

    const applied = await applyRemoteMemos([remoteMemo("new"), deletedMemo("gone")], 10);
    expect(applied).toEqual({ saved: [memo("new")], deleted: ["gone"] });
    expect(await getAllMemos()).toEqual([memo("new")]);
    expect(await getSeq("memos")).toBe(10);
  });

  it("手元にあるメモも、送信待ちがなければ、受け取った内容で上書きする", async () => {
    await saveMemoSent(memo("a", "古い内容"));

    const applied = await applyRemoteMemos([remoteMemo("a", "新しい内容")], 1);
    expect(applied.saved).toEqual([memo("a", "新しい内容")]);
    expect(await getMemo("a")).toEqual(memo("a", "新しい内容"));
  });

  it("入っているカテゴリも、受け取ったとおりに保存する", async () => {
    const categorized = memo("a", "a", { categoryId: "c" });
    await applyRemoteMemos([{ ...categorized, deletedAt: null }], 1);
    expect(await getMemo("a")).toEqual(categorized);
  });

  it("ゴミ箱に入れた時刻も、受け取ったとおりに保存する", async () => {
    const trashed = memo("a", "a", { trashedAt: 300 });
    await applyRemoteMemos([{ ...trashed, deletedAt: null }], 1);
    expect(await getMemo("a")).toEqual(trashed);
  });

  it("削除を優先する: 送信待ちに手元の編集があっても、メモも送信待ちも消す", async () => {
    await saveMemo(memo("a", "手元の編集"));
    const applied = await applyRemoteMemos([deletedMemo("a")], 1);

    expect(applied.deleted).toEqual(["a"]);
    expect(await getMemo("a")).toBeUndefined();
    expect(await getOutbox()).toEqual([]);
  });

  it("送信待ちのあるメモは、受け取った内容で上書きしない(まだ送っていない手元の変更を優先する)", async () => {
    await saveMemo(memo("a", "手元の編集"));
    const applied = await applyRemoteMemos([remoteMemo("a", "サーバの内容")], 1);

    expect(applied.saved).toEqual([]);
    expect(await getMemo("a")).toEqual(memo("a", "手元の編集"));
    expect(await getOutbox()).toEqual([entry("a", "patch")]);
  });

  // 終わりの失敗(tx.done)を受けきれないと、expect は通っても、テスト全体の実行が「処理されなかったエラー」で失敗する。それで確かめる
  it("途中で失敗したら、何も反映せず、番号も進めない(次の受け取りでやり直せる)", async () => {
    await saveMemoSent(memo("gone"));
    failNextWrite();

    await expect(applyRemoteMemos([remoteMemo("new"), deletedMemo("gone")], 10)).rejects.toThrow();
    expect(await getAllMemos()).toEqual([memo("gone")]);
    expect(await getSeq("memos")).toBe(0);
  });

  it("手元で消して、まだ送っていないメモは、受け取っても生き返らない", async () => {
    await saveMemo(memo("a"));
    await removeMemo("a");
    const applied = await applyRemoteMemos([remoteMemo("a", "サーバの内容")], 1);

    expect(applied.saved).toEqual([]);
    expect(await getMemo("a")).toBeUndefined();
    expect(await getOutbox()).toEqual([entry("a", "delete")]);
  });
});

describe("送り終えた後(removeOutboxEntry)", () => {
  it("送信待ちを消す", async () => {
    await saveMemo(memo("a"));
    const [entry] = await getOutbox();
    await removeOutboxEntry(entry);
    expect(await getOutbox()).toEqual([]);
  });

  it("送っている間に積み直されていたら(印が違えば)、消さない", async () => {
    await saveMemo(memo("a", "送ったもの"));
    const [sent] = await getOutbox();
    await saveMemo(memo("a", "送っている間の編集"));

    await removeOutboxEntry(sent);
    expect(await getOutbox()).toEqual([entry("a", "patch")]);
  });

  it("送っている間に、受け取った削除で送信待ちが消えていたら、何もしない", async () => {
    await saveMemo(memo("a"));
    const [sent] = await getOutbox();
    await applyRemoteMemos([deletedMemo("a")], 1);

    await expect(removeOutboxEntry(sent)).resolves.toBeUndefined();
    expect(await getOutbox()).toEqual([]);
  });
});

// カテゴリは、メモと同じ仕組み(送信待ち・受け取りの決まり)で保存する。ここでは、カテゴリのストアと番号に入ることを確かめる
describe("カテゴリ", () => {
  it("保存すると、カテゴリと、カテゴリの送信待ち(put)が残る。消すと delete になる", async () => {
    await saveCategory(category("c", "買い物"));
    expect(await getCategory("c")).toEqual(category("c", "買い物"));
    expect(await getOutbox()).toEqual([entry("c", "put", "categories")]);

    await removeCategory("c");
    expect(await getCategory("c")).toBeUndefined();
    expect(await getOutbox()).toEqual([entry("c", "delete", "categories")]);
  });

  it("受け取ったカテゴリを保存・削除し、番号はメモと別に覚える", async () => {
    await applyRemoteMemos([], 3);
    await applyRemoteCategories([remoteCategory("gone")], 4);

    const applied = await applyRemoteCategories(
      [remoteCategory("new"), deletedCategory("gone")],
      10,
    );
    expect(applied).toEqual({ saved: [category("new")], deleted: ["gone"] });
    expect(await getAllCategories()).toEqual([category("new")]);
    expect(await getSeq("categories")).toBe(10);
    expect(await getSeq("memos")).toBe(3);
    // メモのストアには入れない
    expect(await getAllMemos()).toEqual([]);
  });

  it("送信待ちのあるカテゴリは、受け取った内容で上書きしない", async () => {
    await saveCategory(category("c", "手元の名前"));
    const applied = await applyRemoteCategories([remoteCategory("c", "サーバの名前")], 1);

    expect(applied.saved).toEqual([]);
    expect(await getCategory("c")).toEqual(category("c", "手元の名前"));
  });
});

// 画面がなくなる直前に残し(keepUnsaved)、次に開いたときに重ねる(takeUpUnsaved)
describe("保存し終えたと分かっていない文字", () => {
  const keepBody = (text = "打った本文", updatedAt = 10) =>
    keepUnsaved({ store: "memos", id: "a", text, updatedAt });
  const keepName = () =>
    keepUnsaved({ store: "categories", id: "c", text: "打った名前", updatedAt: 10 });

  it("本文だけを今の行に重ねて保存し、本文の変更として送信待ちに積む(ほかで戻したメモを、ゴミ箱に入れない等)", async () => {
    const current = memo("a", "前の本文", { trashedAt: 3, categoryId: "c", updatedAt: 5 });
    await saveMemoSent(current);
    keepBody();
    expect(await takeUpUnsaved("memos")).toEqual(["a"]);
    expect(await getMemo("a")).toEqual({ ...current, body: "打った本文", updatedAt: 10 });
    expect(await getOutbox()).toMatchObject([{ id: "a", changed: ["body", "updatedAt"] }]);
    expect(await getUnsaved()).toEqual([]);
  });

  it("2つのタブが同時に重ねても、片方だけが重ね、もう片方は失敗とはしない", async () => {
    const failed = vi.fn();
    onWriteFailed(failed);
    await saveMemoSent(memo("a"));
    keepBody();
    const both = await Promise.all([takeUpUnsaved("memos"), takeUpUnsaved("memos")]);
    expect(both.flat()).toEqual(["a"]);
    expect(failed).not.toHaveBeenCalled();
  });

  it("端末にないメモの文字が残っていても、同じ ID のメモを受け取れる", async () => {
    keepBody();
    await applyRemoteMemos([remoteMemo("a", "届いた本文")], 1);
    expect((await getMemo("a"))?.body).toBe("届いた本文");
  });

  it("まだ送っていない変更に、足し合わせて積む", async () => {
    await saveMemoSent(memo("a"));
    await putMemo(memo("a", "a", { trashedAt: 3 }), ["trashedAt"]);
    keepBody();
    await takeUpUnsaved("memos");
    expect(await getOutbox()).toMatchObject([{ changed: ["body", "updatedAt", "trashedAt"] }]);
  });

  it("行の方が後に直されていれば(画像を付けた等)、直した時刻は戻さない", async () => {
    await saveMemoSent(memo("a", "前の本文", { updatedAt: 20 }));
    keepBody();
    await takeUpUnsaved("memos");
    expect(await getMemo("a")).toEqual(memo("a", "打った本文", { updatedAt: 20 }));
  });

  it.each([
    ["本文を保存した(このタブ・ほかのタブで)", () => putMemo(memo("a", "新しい本文"), ["body"])],
    [
      "ほかの端末から違う本文を受け取った",
      () => applyRemoteMemos([remoteMemo("a", "新しい本文")], 1),
    ],
  ])("その後に%sら、残した本文は捨てる", async (_, write) => {
    await saveMemoSent(memo("a"));
    keepBody();
    await write();
    expect(await takeUpUnsaved("memos")).toEqual([]);
    expect((await getMemo("a"))?.body).toBe("新しい本文");
  });

  it("ほかの項目の送っていない変更があり、受け取った行を使わないときも、本文が違えば、残した本文は捨てる(送ると、ほかの端末の新しい本文を戻すため)", async () => {
    await saveMemoSent(memo("a"));
    await putMemo(memo("a", "a", { trashedAt: 3 }), ["trashedAt"]);
    keepBody();
    await applyRemoteMemos([remoteMemo("a", "新しい本文")], 1);
    expect(await takeUpUnsaved("memos")).toEqual([]);
    expect(await getOutbox()).toMatchObject([{ changed: ["trashedAt"] }]);
  });

  it.each([
    ["本文のほかの項目を保存して", () => putMemo(memo("a", "a", { trashedAt: 3 }), ["trashedAt"])],
    [
      "本文が同じままのメモを受け取って",
      () => applyRemoteMemos([{ ...remoteMemo("a"), categoryId: "c" }], 1),
    ],
    [
      "本文の送っていない変更があり、受け取った本文を使わなくて",
      async () => {
        await putMemo(memo("a", "先に打った本文"), ["body"]);
        keepBody();
        await applyRemoteMemos([remoteMemo("a", "サーバの本文")], 1);
      },
    ],
  ])("%sも、残した本文は重ねる", async (_, write) => {
    await saveMemoSent(memo("a"));
    keepBody();
    await write();
    expect(await takeUpUnsaved("memos")).toEqual(["a"]);
    expect((await getMemo("a"))?.body).toBe("打った本文");
  });

  it("消したメモは戻さず、送信待ちも変えず、残した本文は捨てる", async () => {
    const errors = vi.spyOn(console, "error");
    await saveMemoSent(memo("a"));
    await removeMemo("a");
    keepBody();
    expect(await takeUpUnsaved("memos")).toEqual([]);
    expect(await getMemo("a")).toBeUndefined();
    expect(await getOutbox()).toEqual([entry("a", "delete")]);
    expect(await getUnsaved()).toEqual([]);
    expect(errors).not.toHaveBeenCalled();
  });

  describe("空にして離れたメモ(leftEmpty)", () => {
    const leaveEmpty = (text?: string) =>
      keepUnsaved({
        store: "memos",
        id: "a",
        updatedAt: 10,
        leftEmpty: true,
        ...(text === undefined ? {} : { text }),
      });

    it("消してよければ消し、送信待ちに積む", async () => {
      await saveMemoSent(memo("a", " \n"));
      leaveEmpty();
      expect(await takeUpUnsaved("memos", { removesEmpty: true })).toEqual(["a"]);
      expect(await getMemo("a")).toBeUndefined();
      expect(await getOutbox()).toEqual([entry("a", "delete")]);
      expect(await getUnsaved()).toEqual([]);
    });

    it("空にしたことを保存し終えていなくても、消す", async () => {
      await saveMemoSent(memo("a", "前の本文"));
      leaveEmpty("");
      await takeUpUnsaved("memos", { removesEmpty: true });
      expect(await getMemo("a")).toBeUndefined();
    });

    it("まだ消すか決められなければ、空にしたことだけを重ね、次に消す", async () => {
      await saveMemoSent(memo("a", "前の本文"));
      leaveEmpty("");
      expect(await takeUpUnsaved("memos")).toEqual(["a"]);
      expect((await getMemo("a"))?.body).toBe("");
      expect(await getUnsaved()).toEqual([
        { store: "memos", id: "a", updatedAt: 10, leftEmpty: true },
      ]);
      await markAllSent();
      await takeUpUnsaved("memos", { removesEmpty: true });
      expect(await getMemo("a")).toBeUndefined();
    });

    it("まだ送っていない変更があれば、消さずに印を残す(受け取った行は重ねていないため、ほかの端末で付けた画像等を知らない)", async () => {
      await saveMemo(memo("a", ""));
      leaveEmpty();
      await takeUpUnsaved("memos", { removesEmpty: true });
      expect(await getMemo("a")).toEqual(memo("a", ""));
      expect(await getUnsaved()).toMatchObject([{ id: "a", leftEmpty: true }]);
    });

    it.each([
      ["本文を保存していれば", () => putMemo(memo("a", "書き直した"), ["body"])],
      [
        "ほかの端末の本文を受け取っていれば",
        () => applyRemoteMemos([remoteMemo("a", "書き直した")], 1),
      ],
      [
        "画像を付けていれば",
        () => putMemo(memo("a", "", { images: [memoImage("i")] }), ["images"]),
      ],
    ])("その後に%s、消さない", async (_, write) => {
      await saveMemoSent(memo("a", ""));
      leaveEmpty();
      await write();
      await markAllSent();
      const written = await getMemo("a");
      await takeUpUnsaved("memos", { removesEmpty: true });
      expect(await getMemo("a")).toEqual(written);
    });

    it("離れる前に、ほかで本文が書かれていれば、消さず、空に戻しもしない", async () => {
      await saveMemoSent(memo("a", "ほかで書いた"));
      leaveEmpty();
      await takeUpUnsaved("memos", { removesEmpty: true });
      expect(await getMemo("a")).toEqual(memo("a", "ほかで書いた"));
    });
  });

  it("空のメモでも、離れた印がなければ消さない(書き直そうと空にして、アプリに止められたメモのため)", async () => {
    await saveMemoSent(memo("a", "前の本文"));
    keepBody("");
    await takeUpUnsaved("memos", { removesEmpty: true });
    expect(await getMemo("a")).toEqual(memo("a", "", { updatedAt: 10 }));
  });

  it("行と同じ本文なら、何も変えず、送信待ちにも積まない", async () => {
    await saveMemoSent(memo("a", "打った本文"));
    keepBody();
    expect(await takeUpUnsaved("memos")).toEqual([]);
    expect(await getMemo("a")).toEqual(memo("a", "打った本文"));
    expect(await getOutbox()).toEqual([]);
  });

  it("重ねられなければ(容量の不足等)残し、次に重ねる", async () => {
    silenceErrors();
    await saveMemoSent(memo("a"));
    keepBody();
    failNextWrite();
    expect(await takeUpUnsaved("memos")).toEqual([]);
    expect(await takeUpUnsaved("memos")).toEqual(["a"]);
    expect((await getMemo("a"))?.body).toBe("打った本文");
  });

  it("時刻を渡すと、それより後に打ったものだけを重ね、ほかは残す", async () => {
    await saveMemoSent(memo("a"));
    keepBody("打った本文", 10);
    expect(await takeUpUnsaved("memos", { typedAfter: 10 })).toEqual([]);
    expect(await takeUpUnsaved("memos", { typedAfter: 9 })).toEqual(["a"]);
  });

  it("重ねずに残すと決めたもの(except)は、残す", async () => {
    await saveMemoSent(memo("a"));
    keepBody();
    expect(await takeUpUnsaved("memos", { except: new Set(["a"]) })).toEqual([]);
    expect(await takeUpUnsaved("memos", { except: new Set(["b"]) })).toEqual(["a"]);
  });

  it("カテゴリの名前も、今の行に重ねて保存し、送信待ちに積む。メモのものとは別に重ねる", async () => {
    await applyRemoteCategories([remoteCategory("c", "前の名前")], 1);
    await saveMemoSent(memo("a"));
    keepBody();
    keepName();
    expect(await takeUpUnsaved("categories")).toEqual(["c"]);
    expect(await getCategory("c")).toEqual({ ...category("c", "打った名前"), updatedAt: 10 });
    expect(await getOutbox()).toEqual([entry("c", "put", "categories")]);
    expect(await takeUpUnsaved("memos")).toEqual(["a"]);
  });

  it.each([
    ["保存した", () => putCategory(category("c", "新しい名前"), false)],
    ["新しいカテゴリとして保存した", () => putCategory(category("c", "新しい名前"), true)],
    [
      "ほかの端末から受け取った",
      () => applyRemoteCategories([remoteCategory("c", "新しい名前")], 2),
    ],
  ])("その後にカテゴリの名前を%sら、残した名前は捨てる", async (_, write) => {
    await applyRemoteCategories([remoteCategory("c", "前の名前")], 1);
    keepName();
    await write();
    expect(await takeUpUnsaved("categories")).toEqual([]);
    expect((await getCategory("c"))?.name).toBe("新しい名前");
  });

  it("送っていない変更のあるカテゴリは、違う名前を受け取っても、残した名前を重ねる(丸ごと送るため、手元の名前が勝つ)", async () => {
    await saveCategory(category("c", "送っていない名前"));
    keepName();
    await applyRemoteCategories([remoteCategory("c", "ほかの端末の名前")], 1);
    expect(await takeUpUnsaved("categories")).toEqual(["c"]);
    expect((await getCategory("c"))?.name).toBe("打った名前");
  });

  it("カテゴリの行の方が後に変わっていれば、変えた時刻は戻さない", async () => {
    const current = category("c", "前の名前", { updatedAt: 20 });
    await applyRemoteCategories([{ ...current, deletedAt: null }], 1);
    keepName();
    await takeUpUnsaved("categories");
    expect(await getCategory("c")).toEqual({ ...current, name: "打った名前" });
  });

  it("残すのに失敗しても(容量の不足等)、記録するだけにする", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await saveMemoSent(memo("a"));
    const restore = failWrites();
    keepBody();
    await vi.waitFor(() => expect(errors).toHaveBeenCalledOnce());
    restore();
    expect(await takeUpUnsaved("memos")).toEqual([]);
  });

  it("行と同じ名前なら、何も変えず、送信待ちにも積まない", async () => {
    await applyRemoteCategories([remoteCategory("c", "打った名前")], 1);
    keepName();
    expect(await takeUpUnsaved("categories")).toEqual([]);
    expect(await getOutbox()).toEqual([]);
  });

  it.each([
    ["メモを消した", () => removeMemo("a")],
    ["メモが消されたと受け取った", () => applyRemoteMemos([deletedMemo("a")], 1)],
  ])(
    "%sら、残した本文も捨てる(サインアウトで、送れていないものとして数えないように)",
    async (_, remove) => {
      await saveMemoSent(memo("a"));
      keepBody();
      await remove();
      expect(await getUnsaved()).toEqual([]);
    },
  );

  it.each([
    ["メモの本文", keepBody, () => putMemo(memo("a", "打った本文"), ["body"])],
    ["カテゴリの名前", keepName, () => putCategory(category("c", "打った名前"), false)],
  ])("%sを、消された後に保存しようとしたときも、残した文字は捨てる", async (_, keep, save) => {
    keep();
    await save();
    expect(await getUnsaved()).toEqual([]);
  });

  it("カテゴリを消したら、残した名前も捨てる", async () => {
    await saveCategory(category("c"));
    keepName();
    await removeCategory("c");
    expect(await getUnsaved()).toEqual([]);
  });

  it("消したカテゴリは戻さず、残した名前は捨てる", async () => {
    const errors = vi.spyOn(console, "error");
    await removeCategory("c");
    keepName();
    expect(await takeUpUnsaved("categories")).toEqual([]);
    expect(await getUnsaved()).toEqual([]);
    expect(errors).not.toHaveBeenCalled();
    expect(await getCategory("c")).toBeUndefined();
    expect(await getOutbox()).toEqual([entry("c", "delete", "categories")]);
  });
});

describe("画像", () => {
  // Blob は toEqual では中身を比べないため、中身(text)と形式で確かめる
  it("付けた画像を残すと、大きい画像とサムネイルが別々に(中身も形式もそのまま)残り、送信待ち(put)に積まれる", async () => {
    await saveImage("i");
    const large = await getImage("i", "large");
    const thumb = await getImage("i", "thumb");
    expect(await large?.text()).toBe("i-large");
    expect(large?.type).toBe("image/webp");
    expect(await thumb?.text()).toBe("i-thumb");
    expect(thumb?.type).toBe("image/webp");
    expect(await getOutbox()).toEqual([entry("i", "put", "images")]);
  });

  // 端末に入っている、画像の行そのもの
  async function storedRecord(id: string, kind: "large" | "thumb"): Promise<unknown> {
    const db = await openDB(DB_NAME);
    const record: unknown = await db.get("images", [id, kind]);
    db.close();
    return record;
  }

  // Safari のプライベートブラウズは Blob を保存できないため、付けた画像も読んだ画像も、バイト列と形式で残す
  it("付けた画像も、サーバから読んだ画像も、Blob でなくバイト列と形式で残す", async () => {
    await saveImage("i");
    await saveMemoSent(memo("a", "本文", { images: [memoImage("r")] }));
    await putReceivedImage("a", "r", "thumb", new Blob(["x"], { type: "image/webp" }));

    const bytes = (text: string) => new TextEncoder().encode(text).buffer;
    expect(await storedRecord("i", "large")).toEqual({
      id: "i",
      kind: "large",
      bytes: bytes("i-large"),
      type: "image/webp",
    });
    expect(await storedRecord("r", "thumb")).toEqual({
      id: "r",
      kind: "thumb",
      bytes: bytes("x"),
      type: "image/webp",
    });
  });

  it("付けた画像は、書き終えるのを待たずに読んでも、読める(後から呼んだ読み書きは、画像を書いた後に動く)。書けたら true で知らせる", async () => {
    const written = putImage("i", slowImages("i"));
    const [large, outbox] = await Promise.all([getImage("i", "large"), getOutbox()]);
    expect(await large?.text()).toBe("i-large");
    expect(outbox).toEqual([entry("i", "put", "images")]);
    await expect(written).resolves.toBe(true);
  });

  it("中身を読めない画像は、書けなかったと知らせ(false で解決する)、画像も送信待ちも残さない。その後の読み書きは止まらない", async () => {
    silenceErrors();
    const failed = vi.fn();
    onWriteFailed(failed);
    const unreadable = images("i");
    unreadable.large.arrayBuffer = () => Promise.reject(new Error("unreadable"));
    await expect(putImage("i", unreadable)).resolves.toBe(false);
    expect(failed).toHaveBeenCalledExactlyOnceWith("images");

    expect(await getImage("i", "large")).toBeUndefined();
    expect(await getImage("i", "thumb")).toBeUndefined();
    expect(await getOutbox()).toEqual([]);
    await expect(putMemo(memo("a"))).resolves.toEqual({ kind: "written", memo: memo("a") });
  });

  it("前に Blob のまま残した画像も、そのまま読める", async () => {
    // アプリの形で、データベースを作っておく
    await saveImage("other");
    const db = await openDB(DB_NAME);
    await db.put("images", {
      id: "old",
      kind: "large",
      blob: new Blob(["old"], { type: "image/png" }),
    });
    db.close();

    const large = await getImage("old", "large");
    expect(await large?.text()).toBe("old");
    expect(large?.type).toBe("image/png");
  });

  it("サーバから読んだ画像は、メモに付いていれば残し、送信待ちには積まない", async () => {
    await saveMemoSent(memo("a", "本文", { images: [memoImage("i")] }));
    await putReceivedImage("a", "i", "thumb", new Blob(["x"]));
    expect(await (await getImage("i", "thumb"))?.text()).toBe("x");
    expect(await getOutbox()).toEqual([]);
  });

  it("サーバから読んだ画像が、付いていたメモから外れていれば残さない(読んでいる間に、受け取った変更で外れた)", async () => {
    await saveMemoSent(memo("a", "本文", { images: [memoImage("other")] }));
    await saveMemoSent(memo("b", "本文", { images: [memoImage("i")] }));
    await putReceivedImage("a", "i", "thumb", new Blob(["x"]));
    expect(await getImage("i", "thumb")).toBeUndefined();
  });

  it("サーバから読んだ画像の、付いていたメモが端末になければ残さない(読んでいる間に、受け取った変更でメモごと消えた)", async () => {
    await saveMemoSent(memo("b", "本文", { images: [memoImage("i")] }));
    await putReceivedImage("a", "i", "thumb", new Blob(["x"]));
    expect(await getImage("i", "thumb")).toBeUndefined();
  });

  it("積み直す(requeueImages)と、端末に両方残っている画像だけを送信待ちに積み、積んだかを返す", async () => {
    await saveImage("both");
    await saveMemoSent(memo("a", "本文", { images: [memoImage("thumbOnly")] }));
    await putReceivedImage("a", "thumbOnly", "thumb", new Blob(["x"]));
    await clearOutbox();

    expect(await requeueImages(["both", "thumbOnly", "absent"])).toBe(true);
    expect(await getOutbox()).toEqual([entry("both", "put", "images")]);
  });

  it("積み直せる画像がなければ、何も積まず false", async () => {
    await saveMemoSent(memo("a", "本文", { images: [memoImage("thumbOnly")] }));
    await putReceivedImage("a", "thumbOnly", "thumb", new Blob(["x"]));
    expect(await getImage("thumbOnly", "thumb")).toBeDefined();
    expect(await requeueImages(["thumbOnly", "absent"])).toBe(false);
    expect(await getOutbox()).toEqual([]);
  });

  it("残していない画像は undefined", async () => {
    await saveImage("i");
    expect(await getImage("other", "large")).toBeUndefined();
  });

  it("片方だけ残らない: 途中で失敗したら、画像も送信待ちも残さない", async () => {
    const error = silenceErrors();
    failNextWrite();
    putImage("i", images("i"));
    await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());

    expect(await getImage("i", "large")).toBeUndefined();
    expect(await getImage("i", "thumb")).toBeUndefined();
    expect(await getOutbox()).toEqual([]);
  });
});

// 画像が外れた(メモを保存・削除した・受け取った)ら、その画像を端末から消し、まだ送っていなければ送信待ちからも外す
describe("外れた画像の片付け", () => {
  // 大きい画像とサムネイルの両方が、端末に残っているか
  async function stored(id: string): Promise<boolean[]> {
    return Promise.all(
      (["large", "thumb"] as const).map(async (kind) => (await getImage(id, kind)) !== undefined),
    );
  }

  // 画像を2枚付けたメモを、送り終えた状態で用意する(画像の送信待ちは残す)
  async function memoWithImages(): Promise<void> {
    await saveImage("x");
    await saveImage("y");
    await saveMemoSent(memo("a", "本文", { images: [memoImage("x"), memoImage("y")] }));
  }

  it("保存で外れた画像は、大きい画像もサムネイルも消し、送信待ちから外す。残した画像は残す", async () => {
    await memoWithImages();
    await saveMemo(memo("a", "本文", { images: [memoImage("y")] }));
    expect(await stored("x")).toEqual([false, false]);
    expect(await stored("y")).toEqual([true, true]);
    expect(await getOutbox()).toEqual(
      expect.arrayContaining([entry("y", "put", "images"), entry("a", "patch")]),
    );
    expect(await getOutbox()).toHaveLength(2);
  });

  it("画像が変わらない保存では、何も消さない", async () => {
    await memoWithImages();
    await saveMemo(memo("a", "直した", { images: [memoImage("x"), memoImage("y")] }));
    expect(await stored("x")).toEqual([true, true]);
    expect(await stored("y")).toEqual([true, true]);
  });

  it("新しいメモを保存しても、ほかの画像には触れない", async () => {
    await saveImage("x");
    await saveMemo(memo("b", "本文", { images: [memoImage("x")] }));
    expect(await stored("x")).toEqual([true, true]);
    expect(await getOutbox()).toHaveLength(2);
  });

  it("メモを消すと、付いていた画像を全部消し、送信待ちから外す(メモの送信待ちは delete になる)", async () => {
    await memoWithImages();
    await removeMemo("a");
    expect(await stored("x")).toEqual([false, false]);
    expect(await stored("y")).toEqual([false, false]);
    expect(await getOutbox()).toEqual([entry("a", "delete")]);
  });

  it("受け取った削除で、付いていた画像も消し、送信待ちから外す", async () => {
    await memoWithImages();
    await applyRemoteMemos([{ ...deletedMemo("a") }], 1);
    expect(await stored("x")).toEqual([false, false]);
    expect(await stored("y")).toEqual([false, false]);
    expect(await getOutbox()).toEqual([]);
  });

  it("受け取った内容で外れた画像(ほかの端末で外した)を消す", async () => {
    await memoWithImages();
    await applyRemoteMemos([{ ...remoteMemo("a"), images: [memoImage("y")] }], 1);
    expect(await stored("x")).toEqual([false, false]);
    expect(await stored("y")).toEqual([true, true]);
  });

  it("送信待ちのあるメモは上書きしないため、受け取っても画像は消さない", async () => {
    await saveImage("x");
    await saveMemo(memo("a", "本文", { images: [memoImage("x")] }));
    await applyRemoteMemos([{ ...remoteMemo("a"), images: [] }], 1);
    expect(await stored("x")).toEqual([true, true]);
  });

  it("カテゴリを受け取っても、メモの画像には触れない", async () => {
    await memoWithImages();
    await applyRemoteCategories([remoteCategory("c")], 1);
    expect(await stored("x")).toEqual([true, true]);
  });

  it("一部の項目だけの保存では、渡したメモの画像ではなく、重ねて書いた行の画像と比べる(画像を変えていなければ消さない)", async () => {
    await saveImage("x");
    await saveMemoSent(memo("a", "本文", { images: [memoImage("x")] }));
    await putMemo(memo("a", "直した", { images: [] }), ["body"]);
    expect(await stored("x")).toEqual([true, true]);
    expect(await getMemo("a")).toMatchObject({ images: [memoImage("x")] });
  });

  it("片方だけ変わらない: 保存が途中で失敗したら、外した画像も消さない", async () => {
    await memoWithImages();
    const error = silenceErrors();
    failNextWrite();
    putMemo(memo("a", "本文", { images: [] }));
    await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
    expect(await stored("x")).toEqual([true, true]);
    expect(await getMemo("a")).toMatchObject({ images: [memoImage("x"), memoImage("y")] });
  });
});

// 今より1つ新しい版で、アプリのデータベースを開いて閉じる(アプリの接続は、このとき譲って閉じる)。
// 待たされたら(アプリが譲らなければ)、時間切れを待たずに、その場で失敗させる
async function openNewerVersion(): Promise<void> {
  const { version } = (await indexedDB.databases()).find(({ name }) => name === DB_NAME) ?? {};
  if (!version) throw new Error("meep database is not opened");
  const newer = await new Promise<IDBPDatabase>((resolve, reject) => {
    openDB(DB_NAME, version + 1, {
      blocked() {
        reject(new Error("The newer version was blocked"));
      },
    }).then(resolve, reject);
  });
  newer.close();
}

// このファイルの最後に置く。譲るとアプリの接続が閉じて戻らず、この後は、このファイルの中で保存できないため
describe("新しい版に譲る(このファイルの最後)", () => {
  it("新しい版がデータベースを開こうとしたら、接続を閉じて譲り、譲ったことを知らせる(新しい版を待たせない)", async () => {
    // アプリの接続を開いておく
    await getSeq("memos");
    const yielded = vi.fn();
    onYielded(yielded);
    await openNewerVersion();
    // 画面は、古い画面として書くのを止める
    expect(yielded).toHaveBeenCalledOnce();
  });

  it("譲った後の書き込みは失敗するが、失敗としては知らせない(譲ったことで伝えるため)", async () => {
    const error = silenceErrors();
    const failed = vi.fn();
    onWriteFailed(failed);

    putMemo(memo("a"));
    await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
    expect(failed).not.toHaveBeenCalled();
  });
});

// 「新しい版に譲る」の後に置く。消すとアプリの接続が閉じて戻らないため
describe("全部消す(deleteDatabase。このファイルの最後)", () => {
  it("消せなかったら、新しい版に譲ったときと同じく知らせる(この後の書き込みが、黙って失敗し続けないように)", async () => {
    const yielded = vi.fn();
    onYielded(yielded);
    // 前のテストで新しい版に譲ったため、登録したときにも知らせる。消せなかったときの知らせだけを数える
    yielded.mockClear();
    const failure = new DOMException("Failed", "UnknownError");
    vi.spyOn(indexedDB, "deleteDatabase").mockImplementationOnce(() => {
      throw failure;
    });

    await expect(deleteDatabase()).rejects.toBe(failure);
    expect(yielded).toHaveBeenCalledOnce();
  });

  it("データベースごと消す(メモ・カテゴリ・画像・送信待ち・受け取った番号の、どれも残らない)", async () => {
    await deleteDatabase();
    expect((await indexedDB.databases()).map(({ name }) => name)).not.toContain(DB_NAME);
  });
});

// 「全部消す」の後に置く。開き直すのは Service Worker だけのため、ここで初めて Service Worker として動かす
describe("Service Worker は、譲った後に開き直す(このファイルの最後)", () => {
  it("譲った後も、次に使うときに開き直して保存できる", async () => {
    reopenAfterYielding();
    putMemo(memo("a"));
    await vi.waitFor(async () => expect(await getMemo("a")).toEqual(memo("a")));
  });

  it("ほかの所(サインアウトした画面)がデータベースを消しても、開き直して、消した後のデータベースを使う", async () => {
    await deleteDB(DB_NAME);
    expect(await getMemo("a")).toBeUndefined();

    putMemo(memo("b"));
    await vi.waitFor(async () => expect(await getMemo("b")).toEqual(memo("b")));
  });
});

// 「Service Worker は、譲った後に開き直す」の後に置く。データベースをこの版より新しくして、戻さないため
describe("開いたときに、既に新しい版になっていたら(このファイルの最後)", () => {
  it("新しい版に譲ったときと同じく知らせる。開けなかった後に登録した先にも知らせる(画面は、同期を後から始めるため)", async () => {
    await openNewerVersion();
    vi.resetModules();
    const fresh = await import("./db");
    const before = vi.fn();
    fresh.onYielded(before);

    await expect(fresh.getSeq("memos")).rejects.toMatchObject({ name: "VersionError" });
    expect(before).toHaveBeenCalledOnce();
    const after = vi.fn();
    fresh.onYielded(after);
    expect(after).toHaveBeenCalledOnce();
  });

  it("その後の書き込みの失敗は、失敗としては知らせない(古いと知らせたため)", async () => {
    const error = silenceErrors();
    const { onWriteFailed, putMemo: put } = await import("./db");
    const failed = vi.fn();
    onWriteFailed(failed);

    put(memo("a"));
    await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
    expect(failed).not.toHaveBeenCalled();
  });
});

// 「開いたときに、既に新しい版になっていたら」の後に置く。新しくした版のデータベースを、消してから使うため
describe("ほかのタブのサインアウトがデータベースを消すとき(このファイルの最後)", () => {
  // 接続を開いたほかのタブの、譲ったことの知らせを受ける先
  async function openOtherTab() {
    vi.resetModules();
    const tab = await import("./db");
    await tab.getSeq("memos");
    const yielded = vi.fn();
    tab.onYielded(yielded);
    return yielded;
  }

  it("譲っても、新しい版のときと違い、知らせない(消したタブがサインインの印を消し、読み込み直させるため)", async () => {
    await deleteDB(DB_NAME);
    const yielded = await openOtherTab();
    vi.resetModules();
    const signingOut = await import("./db");

    await signingOut.deleteDatabase();
    expect(yielded).not.toHaveBeenCalled();
  });

  it("譲った後は、知らせなくても、接続を閉じたことにする(この後の書き込みの失敗を、画面が知らせないように)", async () => {
    await deleteDB(DB_NAME);
    vi.resetModules();
    const tab = await import("./db");
    await tab.getSeq("memos");
    expect(tab.isClosed()).toBe(false);

    await deleteDB(DB_NAME);
    expect(tab.isClosed()).toBe(true);
  });

  it("消したタブが消せなかったら、譲ったタブにも知らせる(読み込み直されず、書き込みが失敗し続けるため)", async () => {
    const yielded = await openOtherTab();
    // ほかのタブは、消すのに譲って接続を閉じた後
    await deleteDB(DB_NAME);
    vi.resetModules();
    const signingOut = await import("./db");
    vi.spyOn(indexedDB, "deleteDatabase").mockImplementationOnce(() => {
      throw new DOMException("Failed", "UnknownError");
    });

    await expect(signingOut.deleteDatabase()).rejects.toThrow();
    await vi.waitFor(() => expect(yielded).toHaveBeenCalledOnce());
  });
});
