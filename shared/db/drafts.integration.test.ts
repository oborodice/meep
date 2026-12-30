import { describe, expect, it } from "vitest";
import {
  applyRemoteMemos,
  getDrafts,
  getImage,
  getMemo,
  getOutbox,
  getSeq,
  putDraft,
  putImage,
  putMemo,
  type StoredDraft,
} from "../db";
import { failNextWrite, memo, saveMemo } from "../test/memos";
import { images, slowImages } from "../test/images";
import { memoImage } from "../test/memo";
import { silenceErrors } from "../test/console";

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
