import { describe, expect, it, vi } from "vitest";
import { applyRemoteMemos, getAllMemos, getOutbox, getSeq, hasReceived } from "../db";
import {
  deletedMemo,
  entry,
  failNextWrite,
  getMemo,
  memo,
  remoteMemo,
  removeMemo,
  saveMemo,
  saveMemoSent,
} from "../test/memos";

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

  it("どの行も、前の行の返事を待たずに調べ始める(何百件が届いても、ほかの書き込みを長く待たせないように)", async () => {
    const remote = ["a", "b", "c"].map((id) => remoteMemo(id));
    const asked = new Set<unknown>();
    let askedBeforeAnswer: unknown[] | undefined;
    const get = IDBObjectStore.prototype.get;
    vi.spyOn(IDBObjectStore.prototype, "get").mockImplementation(function (
      this: IDBObjectStore,
      key,
    ) {
      const request = Reflect.apply(get, this, [key]);
      asked.add(key);
      request.addEventListener("success", () => (askedBeforeAnswer ??= [...asked]));
      return request;
    });

    await applyRemoteMemos(remote, 1);
    expect(askedBeforeAnswer).toEqual(["a", "b", "c"]);
  });
});
