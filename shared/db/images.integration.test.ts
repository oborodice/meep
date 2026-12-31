import { openDB } from "idb";
import { describe, expect, it, vi } from "vitest";
import {
  DB_NAME,
  applyRemoteMemos,
  applyRemoteCategories,
  getImage,
  getOutbox,
  getUnsaved,
  keepUnsaved,
  onWriteFailed,
  putImage,
  putMemo,
  putReceivedImage,
} from "../db";
import { remoteCategory } from "../test/categories";
import {
  deletedMemo,
  entry,
  failImageWrites,
  failNextWrite,
  getMemo,
  markAllSent,
  memo,
  remoteMemo,
  removeMemo,
  saveMemo,
  saveMemoSent,
} from "../test/memos";
import { images, saveImage, slowImages } from "../test/images";
import { memoImage } from "../test/memo";
import { silenceErrors } from "../test/console";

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

  it("中身を読めない画像があっても、後からの読み書きは、先に読み始めた画像を待つ", async () => {
    silenceErrors();
    const unreadable = images("j");
    unreadable.large.arrayBuffer = () => Promise.reject(new Error("unreadable"));
    void putImage("i", slowImages("i"));
    void putImage("j", unreadable);
    expect(await getImage("i", "large")).toBeDefined();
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

describe("メモと一緒に書く、付けたばかりの画像", () => {
  const added = (id: string) => ({ ...memoImage(id), ...images(id) });

  it("メモと画像を書き、どちらも送信待ちに積む", async () => {
    const saved = memo("a", "本文", { images: [memoImage("x")] });
    await putMemo(saved, undefined, [added("x")]);
    expect(await getMemo("a")).toEqual(saved);
    expect(await (await getImage("x", "large"))?.text()).toBe("x-large");
    expect(await (await getImage("x", "thumb"))?.text()).toBe("x-thumb");
    expect(await getOutbox()).toEqual([entry("a", "patch"), entry("x", "put", "images")]);
  });

  it("片方だけ残らない: 1枚でも書けなければ、メモも、ほかの画像も、送信待ちも残さない", async () => {
    silenceErrors();
    failImageWrites("y");
    const both = memo("a", "本文", { images: [memoImage("x"), memoImage("y")] });
    await expect(putMemo(both, undefined, [added("x"), added("y")])).resolves.toEqual({
      kind: "failed",
    });
    expect(await getMemo("a")).toBeUndefined();
    expect(await getImage("x", "large")).toBeUndefined();
    expect(await getOutbox()).toEqual([]);
  });

  it("画像の中身を読めなければ、外した画像も、残した文字も消さない", async () => {
    silenceErrors();
    await saveImage("i");
    await saveMemoSent(memo("a", "本文", { images: [memoImage("i")] }));
    keepUnsaved({ store: "memos", id: "a", text: "打った", updatedAt: 2 });
    const unreadable = added("x");
    unreadable.large.arrayBuffer = () => Promise.reject(new Error("unreadable"));
    const next = memo("a", "打った", { images: [memoImage("x")] });
    await expect(putMemo(next, undefined, [unreadable])).resolves.toEqual({ kind: "failed" });
    expect(await getImage("i", "large")).toBeDefined();
    expect(await getUnsaved()).toHaveLength(1);
  });

  it("もう端末にある画像は、送り終えていれば、積み直さない", async () => {
    await saveImage("x");
    await markAllSent();
    await putMemo(memo("a", "本文", { images: [memoImage("x")] }), undefined, [added("x")]);
    expect(await getOutbox()).toEqual([entry("a", "patch")]);
  });

  it("もう端末にある画像は、書き直さない", async () => {
    await saveImage("x");
    const again = { ...added("x"), large: new Blob(["other"], { type: "image/webp" }) };
    await putMemo(memo("a", "本文", { images: [memoImage("x")] }), undefined, [again]);
    expect(await (await getImage("x", "large"))?.text()).toBe("x-large");
  });

  it("受け取り終えるまでは、付ける先のメモが端末になくても、消されたとはせず、失敗とし、画像も残さない", async () => {
    silenceErrors();
    await applyRemoteMemos([remoteMemo("b")], 1, true);
    const unknown = memo("a", "本文", { images: [memoImage("x")] });
    await expect(putMemo(unknown, ["images", "updatedAt"], [added("x")])).resolves.toEqual({
      kind: "failed",
    });
    expect(await getImage("x", "large")).toBeUndefined();
    expect(await getOutbox()).toEqual([]);
  });

  it("付ける先のメモがもう消されていれば、画像も残さない(誰も片付けないため)", async () => {
    await applyRemoteMemos([], 0);
    const gone = memo("a", "本文", { images: [memoImage("x")] });
    await expect(putMemo(gone, ["images", "updatedAt"], [added("x")])).resolves.toEqual({
      kind: "gone",
    });
    expect(await getImage("x", "large")).toBeUndefined();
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
