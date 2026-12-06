import { describe, expect, it, vi } from "vitest";
import {
  applyRemote,
  getAllMemos,
  getMemo,
  getOutbox,
  getSeq,
  putMemo,
  removeOutboxEntry,
} from "./db";
import { deleted, entry, failNextWrite, memo, remote, remove, save, saveSent } from "./test/memos";
import { at } from "./test/time";

describe("書き込みと送信待ち", () => {
  it("保存すると、メモと送信待ち(put)が両方残る", async () => {
    await save(memo("a"));
    expect(await getMemo("a")).toEqual(memo("a"));
    expect(await getOutbox()).toEqual([entry("a", "put")]);
  });

  it("消すと、メモが消え、送信待ちは delete になる", async () => {
    await save(memo("a"));
    await remove("a");
    expect(await getMemo("a")).toBeUndefined();
    expect(await getOutbox()).toEqual([entry("a", "delete")]);
  });

  it("同じメモを何度編集しても、送信待ちは1件のまま。積むたびに印(token)が変わる", async () => {
    await save(memo("a", "1回目"));
    const [first] = await getOutbox();
    await save(memo("a", "2回目"));

    expect(await getMemo("a")).toEqual(memo("a", "2回目"));
    expect(await getOutbox()).toEqual([entry("a", "put")]);
    const [second] = await getOutbox();
    expect(second.token).not.toBe(first.token);
  });

  it("積んだ時刻を覚え、送り終えるまでは、積み直しても最初の時刻のまま(長く送れていないことに気付けるように)", async () => {
    at(100);
    await save(memo("a", "1回目"));
    at(200);
    await remove("a");
    expect(await getOutbox()).toEqual([{ ...entry("a", "delete"), queuedAt: 100 }]);
  });

  it("送り終えた後に積み直したら、その時刻になる", async () => {
    at(100);
    await saveSent(memo("a", "1回目"));
    at(200);
    await save(memo("a", "2回目"));
    expect(await getOutbox()).toEqual([{ ...entry("a", "put"), queuedAt: 200 }]);
  });

  it("片方だけ残らない: 途中で失敗したら、メモも送信待ちも残さない", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    failNextWrite();
    putMemo(memo("a"));
    await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());

    expect(await getAllMemos()).toEqual([]);
    expect(await getOutbox()).toEqual([]);
  });
});

describe("受け取った変更の反映(applyRemote)", () => {
  it("まだ何も受け取っていなければ、番号は0(初めは全件を受け取る)", async () => {
    expect(await getSeq()).toBe(0);
  });

  it("削除されていないメモは保存し、削除されたメモは消す。反映したものを返し、番号を覚える", async () => {
    await saveSent(memo("gone"));

    const applied = await applyRemote([remote("new"), deleted("gone")], 10);
    expect(applied).toEqual({ saved: [memo("new")], deleted: ["gone"] });
    expect(await getAllMemos()).toEqual([memo("new")]);
    expect(await getSeq()).toBe(10);
  });

  it("手元にあるメモも、送信待ちがなければ、受け取った内容で上書きする", async () => {
    await saveSent(memo("a", "古い内容"));

    const applied = await applyRemote([remote("a", "新しい内容")], 1);
    expect(applied.saved).toEqual([memo("a", "新しい内容")]);
    expect(await getMemo("a")).toEqual(memo("a", "新しい内容"));
  });

  it("ゴミ箱に入れた時刻も、受け取ったとおりに保存する", async () => {
    const trashed = memo("a", "a", { trashedAt: 300 });
    await applyRemote([{ ...trashed, deletedAt: null }], 1);
    expect(await getMemo("a")).toEqual(trashed);
  });

  it("削除を優先する: 送信待ちに手元の編集があっても、メモも送信待ちも消す", async () => {
    await save(memo("a", "手元の編集"));
    const applied = await applyRemote([deleted("a")], 1);

    expect(applied.deleted).toEqual(["a"]);
    expect(await getMemo("a")).toBeUndefined();
    expect(await getOutbox()).toEqual([]);
  });

  it("送信待ちのあるメモは、受け取った内容で上書きしない(まだ送っていない手元の変更を優先する)", async () => {
    await save(memo("a", "手元の編集"));
    const applied = await applyRemote([remote("a", "サーバーの内容")], 1);

    expect(applied.saved).toEqual([]);
    expect(await getMemo("a")).toEqual(memo("a", "手元の編集"));
    expect(await getOutbox()).toEqual([entry("a", "put")]);
  });

  // 終わりの失敗(tx.done)を受けきれないと、expect は通っても、テスト全体の実行が「処理されなかったエラー」で失敗する。それで確かめる
  it("途中で失敗したら、何も反映せず、番号も進めない(次の受け取りでやり直せる)", async () => {
    await saveSent(memo("gone"));
    failNextWrite();

    await expect(applyRemote([remote("new"), deleted("gone")], 10)).rejects.toThrow();
    expect(await getAllMemos()).toEqual([memo("gone")]);
    expect(await getSeq()).toBe(0);
  });

  it("手元で消して、まだ送っていないメモは、受け取っても生き返らない", async () => {
    await save(memo("a"));
    await remove("a");
    const applied = await applyRemote([remote("a", "サーバーの内容")], 1);

    expect(applied.saved).toEqual([]);
    expect(await getMemo("a")).toBeUndefined();
    expect(await getOutbox()).toEqual([entry("a", "delete")]);
  });
});

describe("送り終えた後(removeOutboxEntry)", () => {
  it("送信待ちを消す", async () => {
    await save(memo("a"));
    const [entry] = await getOutbox();
    await removeOutboxEntry(entry);
    expect(await getOutbox()).toEqual([]);
  });

  it("送っている間に積み直されていたら(印が違えば)、消さない", async () => {
    await save(memo("a", "送ったもの"));
    const [sent] = await getOutbox();
    await save(memo("a", "送っている間の編集"));

    await removeOutboxEntry(sent);
    expect(await getOutbox()).toEqual([entry("a", "put")]);
  });

  it("送っている間に、受け取った削除で送信待ちが消えていたら、何もしない", async () => {
    await save(memo("a"));
    const [sent] = await getOutbox();
    await applyRemote([deleted("a")], 1);

    await expect(removeOutboxEntry(sent)).resolves.toBeUndefined();
    expect(await getOutbox()).toEqual([]);
  });
});
