import { deleteDB, openDB, type IDBPDatabase } from "idb";
import { describe, expect, it, vi } from "vitest";
import {
  DB_NAME,
  deleteDatabase,
  getMemo,
  getSeq,
  onWriteFailed,
  onYielded,
  putMemo,
  reopenAfterYielding,
} from "../db";
import { memo } from "../test/memos";
import { silenceErrors } from "../test/console";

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
    const fresh = await import("../db");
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
    const { onWriteFailed, putMemo: put } = await import("../db");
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
    const tab = await import("../db");
    await tab.getSeq("memos");
    const yielded = vi.fn();
    tab.onYielded(yielded);
    return yielded;
  }

  it("譲っても、新しい版のときと違い、知らせない(消したタブがサインインの印を消し、読み込み直させるため)", async () => {
    await deleteDB(DB_NAME);
    const yielded = await openOtherTab();
    vi.resetModules();
    const signingOut = await import("../db");

    await signingOut.deleteDatabase();
    expect(yielded).not.toHaveBeenCalled();
  });

  it("譲った後は、知らせなくても、接続を閉じたことにする(この後の書き込みの失敗を、画面が知らせないように)", async () => {
    await deleteDB(DB_NAME);
    vi.resetModules();
    const tab = await import("../db");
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
    const signingOut = await import("../db");
    vi.spyOn(indexedDB, "deleteDatabase").mockImplementationOnce(() => {
      throw new DOMException("Failed", "UnknownError");
    });

    await expect(signingOut.deleteDatabase()).rejects.toThrow();
    await vi.waitFor(() => expect(yielded).toHaveBeenCalledOnce());
  });
});
