import { describe, expect, it } from "vitest";
import {
  applyRemoteMemos,
  getDrafts,
  getImage,
  getOutbox,
  getSeq,
  putDraft,
  putImage,
  putMemo,
  type StoredDraft,
} from "../db";
import { entry, failNextWrite, getMemo, markAllSent, memo, saveMemo } from "../test/memos";
import { images, saveImage, slowImages } from "../test/images";
import { memoImage } from "../test/memo";
import { silenceErrors } from "../test/console";
import { at } from "../test/time";

// 引き取る・タブごとに分ける等は、src/lib/memos/drafts.integration.test.ts で確かめている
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

  it("新しいメモを保存すると、同じ ID の書きかけだけを、メモに付いていない画像と一緒に消す", async () => {
    await saveDraft("a");
    await saveDraft("b");
    await saveMemo(memo("a"));
    expect(await getDrafts()).toEqual([draft("b")]);
    expect(await getImage("a-i", "large")).toBeUndefined();
    expect(await (await getImage("b-i", "large"))?.text()).toBe("b-i-large");
  });

  it("メモが付けた画像は、書きかけから同じ ID のまま引き継ぎ、メモと一緒に、メモを書いた時刻で送信待ちに積む。外した画像は消す", async () => {
    at(100);
    const all = [memoImage("j"), memoImage("removed"), memoImage("i")];
    await putDraft(
      { ...draft("a"), images: all },
      all.map((image) => ({ ...image, ...images(image.id) })),
    );
    at(200);
    await saveMemo(memo("a", "本文", { images: [memoImage("j"), memoImage("i")] }));
    expect(await getDrafts()).toEqual([]);
    for (const id of ["i", "j"]) {
      expect(await (await getImage(id, "large"))?.text()).toBe(`${id}-large`);
      expect(await (await getImage(id, "thumb"))?.text()).toBe(`${id}-thumb`);
    }
    expect(await getImage("removed", "large")).toBeUndefined();
    expect(await getOutbox()).toEqual([
      { ...entry("a", "patch"), queuedAt: 200 },
      { ...entry("i", "put", "images"), queuedAt: 200 },
      { ...entry("j", "put", "images"), queuedAt: 200 },
    ]);
  });

  it("書きかけにない画像は、メモを保存しても、また送信待ちに積まない(もう送り終えていることがあるため)", async () => {
    await saveDraft("a");
    await saveImage("i");
    await markAllSent();
    await saveMemo(memo("a", "本文", { images: [memoImage("i")] }));
    expect(await getOutbox()).toEqual([entry("a", "patch")]);
  });

  it("書きかけと一緒に保存した画像は、残し直しても、送信待ちに積まない(メモを書くまでは、この端末だけのもの)", async () => {
    await saveDraft("a");
    expect(await putImage("a-i", images("other"))).toBe(true);
    expect(await getOutbox()).toEqual([]);
    expect(await (await getImage("a-i", "large"))?.text()).toBe("a-i-large");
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

  it("書きかけの画像の中身を読めなくても、書けなかったと知らせ、その後の読み書きは止まらない", async () => {
    silenceErrors();
    const unreadable = images("i");
    unreadable.large.arrayBuffer = () => Promise.reject(new Error("unreadable"));
    const saving = putDraft(draft("a"), [{ ...memoImage("i"), ...unreadable }]);
    await expect(saving).resolves.toBe(false);
    await expect(putMemo(memo("a"))).resolves.toEqual({ kind: "written", memo: memo("a") });
  });

  it("付けた画像の中身を読めなければ、前の書きかけを、外した画像も含めて残す", async () => {
    silenceErrors();
    await saveDraft("a");
    const unreadable = images("i");
    unreadable.large.arrayBuffer = () => Promise.reject(new Error("unreadable"));
    const next = { ...draft("a"), images: [memoImage("i")] };
    expect(await putDraft(next, [{ ...memoImage("i"), ...unreadable }])).toBe(false);
    expect(await getDrafts()).toEqual([draft("a")]);
    expect(await (await getImage("a-i", "large"))?.text()).toBe("a-i-large");
    expect(await (await getImage("a-i", "thumb"))?.text()).toBe("a-i-thumb");
  });

  it("まだ端末になく、一緒にも渡していない画像は、付けずに残す(中身がどこにもない画像を指さないように)", async () => {
    await saveDraft("a");
    const images = [memoImage("missing"), memoImage("a-i")];
    expect(await putDraft({ ...draft("a"), images, body: "続き" }, [])).toBe(true);
    expect(await getDrafts()).toEqual([{ ...draft("a"), body: "続き" }]);
    expect(await getImage("a-i", "large")).toBeDefined();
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
