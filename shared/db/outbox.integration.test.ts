import { describe, expect, it, vi } from "vitest";
import { MEMO_FIELDS, type MemoField } from "../api";
import {
  applyRemoteMemos,
  deleteCategory,
  deleteMemo,
  getAllMemos,
  getImage,
  getMemo,
  getOutbox,
  onQueued,
  onWriteFailed,
  putCategory,
  putMemo,
  putReceivedImage,
  removeOutboxEntry,
  requeueImages,
} from "../db";
import { category } from "../test/categories";
import {
  deletedMemo,
  entry,
  failNextWrite,
  memo,
  removeMemo,
  saveMemo,
  saveMemoSent,
} from "../test/memos";
import { saveImage } from "../test/images";
import { at } from "../test/time";
import { memoImage } from "../test/memo";
import { silenceErrors } from "../test/console";

// 送信待ちを全部、送り終えたことにする
async function clearOutbox(): Promise<void> {
  for (const entry of await getOutbox()) await removeOutboxEntry(entry);
}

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

describe("画像の積み直し(requeueImages)", () => {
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
});
