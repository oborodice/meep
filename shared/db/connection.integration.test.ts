import { deleteDB, openDB, type IDBPDatabase } from "idb";
import { describe, expect, it, vi } from "vitest";
import {
  DB_NAME,
  DELETE_WAIT_MS,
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
import { closeByBrowser, connectionUsedBy, loseConnection } from "../test/lost-connection";
import { useFakeTimeouts } from "../test/fake-timeouts";
import { holdDelete } from "../test/held-delete";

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

// ここから下は、並び順に頼る(前の describe が残した接続とデータベースから始める)。譲るとアプリの接続が閉じて戻らないため、
// 開いたままの接続を使うテストは、この前に置く
describe("新しい版に譲る", () => {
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

// 消し終えたのが遅くなければ、呼ばない
const unused = () => expect.unreachable();

// 「新しい版に譲る」の後に置く。消すとアプリの接続が閉じて戻らないため
describe("全部消す(deleteDatabase)", () => {
  it("消せなかったら、新しい版に譲ったときと同じく知らせる(この後の書き込みが、黙って失敗し続けないように)", async () => {
    const yielded = vi.fn();
    onYielded(yielded);
    // 前のテストで新しい版に譲ったため、登録したときにも知らせる。消せなかったときの知らせだけを数える
    yielded.mockClear();
    const failure = new DOMException("Failed", "UnknownError");
    vi.spyOn(indexedDB, "deleteDatabase").mockImplementationOnce(() => {
      throw failure;
    });

    await expect(deleteDatabase(unused)).rejects.toBe(failure);
    expect(yielded).toHaveBeenCalledOnce();
  });

  it("ほかの接続が閉じずに(止められたタブ等)、決まった長さを過ぎたら、消せなかったことにする。その後に消し終えたら知らせる", async () => {
    useFakeTimeouts();
    const finishDeleting = holdDelete();
    const deletedLate = vi.fn();
    const deleting = deleteDatabase(deletedLate).then(
      () => "deleted",
      () => "failed",
    );
    await vi.advanceTimersByTimeAsync(DELETE_WAIT_MS - 1);
    expect(await Promise.race([deleting, "waiting"])).toBe("waiting");
    await vi.advanceTimersByTimeAsync(1);
    expect(await deleting).toBe("failed");
    expect(deletedLate).not.toHaveBeenCalled();
    finishDeleting();
    await vi.waitFor(() => expect(deletedLate).toHaveBeenCalledOnce());
  });

  it("待ちきれなかった後に、消すのに失敗したら、消し終えたとは知らせない(メモが残っているのに、サインアウトしたことにしないように)", async () => {
    useFakeTimeouts();
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const finishDeleting = holdDelete();
    const deletedLate = vi.fn();
    const deleting = deleteDatabase(deletedLate).catch(() => "failed");
    await vi.advanceTimersByTimeAsync(DELETE_WAIT_MS);
    expect(await deleting).toBe("failed");
    finishDeleting({ failed: true });
    await vi.waitFor(() => expect(errors).toHaveBeenCalledOnce());
    expect(deletedLate).not.toHaveBeenCalled();
  });

  it("データベースごと消す(メモ・カテゴリ・画像・送信待ち・受け取った番号の、どれも残らない)", async () => {
    await deleteDatabase(unused);
    expect((await indexedDB.databases()).map(({ name }) => name)).not.toContain(DB_NAME);
  });
});

// 「全部消す」の後に置く。開き直すのは Service Worker だけのため、ここで初めて Service Worker として動かす
describe("Service Worker は、譲った後に開き直す", () => {
  it("譲った後も、次に使うときに開き直して保存できる", async () => {
    reopenAfterYielding();
    putMemo(memo("a"));
    await vi.waitFor(async () => expect(await getMemo("a")).toEqual(memo("a")));
  });

  it("ほかの所(サインアウトした画面)がデータベースを消しても、開き直して、消した後のデータベースを使う", async () => {
    await deleteDB(DB_NAME);
    const open = vi.spyOn(indexedDB, "open");
    expect(await getMemo("a")).toBeUndefined();

    putMemo(memo("b"));
    await vi.waitFor(async () => expect(await getMemo("b")).toEqual(memo("b")));
    // 使うたびに開き、接続を増やし続けない
    expect(open).toHaveBeenCalledOnce();
  });
});

// 「Service Worker は、譲った後に開き直す」の後に置く。データベースをこの版より新しくして、戻さないため
describe("開いたときに、既に新しい版になっていたら", () => {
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
describe("ほかのタブのサインアウトがデータベースを消すとき", () => {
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

    await signingOut.deleteDatabase(unused);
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

  it("譲った後、知らせが来ないまま読み込み直されなければ(止められていて、聞き逃した)、しばらくして知らせる", async () => {
    const yielded = await openOtherTab();
    useFakeTimeouts();
    await deleteDB(DB_NAME);
    await vi.advanceTimersByTimeAsync(DELETE_WAIT_MS - 1);
    expect(yielded).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(yielded).toHaveBeenCalledOnce();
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

    await expect(signingOut.deleteDatabase(unused)).rejects.toThrow();
    await vi.waitFor(() => expect(yielded).toHaveBeenCalledOnce());
  });
});

// 「ほかのタブのサインアウトがデータベースを消すとき」の後に置く。データベースを消し、新しい版にもするため
describe("ブラウザが接続を閉じたとき", () => {
  // 接続を開いたタブ。端末には、メモ a がある
  async function openTab() {
    await deleteDB(DB_NAME);
    vi.resetModules();
    const tab = await import("../db");
    await tab.putMemo(memo("a"));
    return { ...tab, use: () => tab.getSeq("memos") };
  }

  // 次に開くのを、失敗させる
  function failNextOpen(): void {
    const { open } = indexedDB;
    vi.spyOn(indexedDB, "open").mockImplementationOnce((name, version) => {
      const request = open.call(indexedDB, `${name}-failing`, version);
      request.addEventListener("upgradeneeded", (e) => {
        // 作る処理(upgrade)に渡さない(渡すと、取り消した失敗を、誰も受けないため)
        e.stopImmediatePropagation();
        request.transaction?.abort();
      });
      return request;
    });
  }

  it("次に使うときに開き直し、残っているデータに続けて保存できる", async () => {
    const tab = await openTab();
    await loseConnection(tab.use);
    const open = vi.spyOn(indexedDB, "open");
    expect(await tab.putMemo(memo("b"))).toEqual({ kind: "written", memo: memo("b") });
    expect(await tab.getAllMemos()).toEqual([memo("a"), memo("b")]);
    // 使うたびに開き、接続を増やし続けない
    expect(open).toHaveBeenCalledOnce();
  });

  it("閉じられた後に初めに使うのが、画面がなくなる直前の書き込み(keepUnsaved)でも残す", async () => {
    const tab = await openTab();
    await loseConnection(tab.use);
    const unsaved = { store: "memos", id: "a", text: "打った本文", updatedAt: 10 } as const;
    tab.keepUnsaved(unsaved);
    expect(await tab.getUnsaved()).toEqual([unsaved]);
  });

  it("開き直せなくても、その次に使うときに、また開き直す", async () => {
    const tab = await openTab();
    await loseConnection(tab.use);
    failNextOpen();
    await expect(tab.getMemo("a")).rejects.toMatchObject({ name: "AbortError" });
    expect(await tab.getMemo("a")).toEqual(memo("a"));
  });

  it("譲った後なら、開き直さない(サインアウトで消したデータベースを、作り直さないように)", async () => {
    const tab = await openTab();
    const connection = await connectionUsedBy(tab.use);
    await deleteDB(DB_NAME);
    await closeByBrowser(connection);

    await expect(tab.getMemo("a")).rejects.toThrow();
    expect((await indexedDB.databases()).map(({ name }) => name)).not.toContain(DB_NAME);
  });

  it("閉じられている間にほかのタブがサインアウトしたと分かったら(closeAfterSignOut)、消したデータベースを作り直さない", async () => {
    const tab = await openTab();
    await loseConnection(tab.use);
    await deleteDB(DB_NAME);
    tab.closeAfterSignOut();

    tab.keepUnsaved({ store: "memos", id: "a", text: "打った本文", updatedAt: 10 });
    await expect(tab.getMemo("a")).rejects.toThrow();
    expect((await indexedDB.databases()).map(({ name }) => name)).not.toContain(DB_NAME);
  });

  it("閉じられている間にほかのタブがサインアウトで消し始めたら、譲る。消すのを待つ間に書いても、消したデータベースを作り直さない", async () => {
    const tab = await openTab();
    await loseConnection(tab.use);
    vi.resetModules();
    const signingOut = await import("../db");
    const finishDeleting = holdDelete();
    const deleting = signingOut.deleteDatabase(unused);
    await vi.waitFor(() => expect(tab.isClosed()).toBe(true));

    const open = vi.spyOn(indexedDB, "open");
    tab.keepUnsaved({ store: "memos", id: "a", text: "打った本文", updatedAt: 10 });
    await expect(tab.getMemo("a")).rejects.toThrow();
    expect(open).not.toHaveBeenCalled();
    finishDeleting();
    await deleting;
  });

  it("初めから開けなかったタブも、ほかのタブがサインアウトで消し始めたら、譲る", async () => {
    vi.resetModules();
    failNextOpen();
    const tab = await import("../db");
    await expect(tab.getMemo("a")).rejects.toMatchObject({ name: "AbortError" });
    vi.resetModules();
    const signingOut = await import("../db");
    const finishDeleting = holdDelete();
    const deleting = signingOut.deleteDatabase(unused);
    await vi.waitFor(() => expect(tab.isClosed()).toBe(true));
    finishDeleting();
    await deleting;
  });

  it("閉じられている間に譲ったサインアウトが消せなかったら、譲ったほかのタブと同じく知らせる(書き込みが失敗し続けるため)", async () => {
    const tab = await openTab();
    const yielded = vi.fn();
    tab.onYielded(yielded);
    await loseConnection(tab.use);
    vi.resetModules();
    const signingOut = await import("../db");
    const finishDeleting = holdDelete();
    const deleting = signingOut.deleteDatabase(unused).catch(() => "failed");
    await vi.waitFor(() => expect(tab.isClosed()).toBe(true));
    expect(yielded).not.toHaveBeenCalled();
    finishDeleting({ failed: true });
    expect(await deleting).toBe("failed");
    await vi.waitFor(() => expect(yielded).toHaveBeenCalledOnce());
  });

  it("開き直せなかった後にこのタブでサインアウトしても、全部消す(サーバだけサインアウトして、端末に残さないように)", async () => {
    const tab = await openTab();
    await loseConnection(tab.use);
    failNextOpen();
    await expect(tab.getMemo("a")).rejects.toMatchObject({ name: "AbortError" });

    await tab.deleteDatabase(unused);
    expect((await indexedDB.databases()).map(({ name }) => name)).not.toContain(DB_NAME);
  });

  it("サインアウトしたと分かったときに、もう開き直していても、閉じて、その後は保存しない", async () => {
    const tab = await openTab();
    await loseConnection(tab.use);
    await tab.use();
    tab.closeAfterSignOut();
    await expect(tab.getMemo("a")).rejects.toThrow();
  });

  it("閉じられている間に新しい版になっていたら、開き直せず、新しい版に譲ったときと同じく知らせる", async () => {
    const tab = await openTab();
    const yielded = vi.fn();
    tab.onYielded(yielded);
    await loseConnection(tab.use);
    await openNewerVersion();
    expect(yielded).not.toHaveBeenCalled();

    await expect(tab.getMemo("a")).rejects.toMatchObject({ name: "VersionError" });
    expect(yielded).toHaveBeenCalledOnce();
    // 開けなかった後にサインアウトを知らされても、処理されないエラーを残さない(残すと、このテストが失敗する)
    tab.closeAfterSignOut();
  });
});
