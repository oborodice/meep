import { deleteDB, openDB, type IDBPDatabase } from "idb";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import {
  DB_NAME,
  DELETE_WAIT_MS,
  deleteDatabase,
  getSeq,
  OPEN_WAIT_MS,
  onWriteFailed,
  onYielded,
  putMemo,
  reopenAfterYielding,
} from "../db";
import { failClears, getMemo, memo } from "../test/memos";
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

// 「新しい版に譲る」の後に置く。消すとアプリの接続が閉じて戻らないため
describe("全部消す(deleteDatabase)", () => {
  // 前のテストで、もう接続を閉じているため、空にはできず、データベースごと消せるかだけで決まる
  beforeEach(() => void silenceErrors());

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

  it("譲った後、読み込み直されなければ(消したタブが消せなかった)、しばらくして知らせる(書き込みが失敗し続けるため)", async () => {
    const yielded = await openOtherTab();
    useFakeTimeouts();
    await deleteDB(DB_NAME);
    await vi.advanceTimersByTimeAsync(DELETE_WAIT_MS - 1);
    expect(yielded).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(yielded).toHaveBeenCalledOnce();
  });

  // 全部のストアに書き(メモ・カテゴリ・画像・送信待ちと、書きかけ等の meta)、消すのをほかの接続(止められたタブ等)に待たされるタブ
  async function openHeldUpTab() {
    await deleteDB(DB_NAME);
    vi.resetModules();
    const tab = await import("../db");
    await tab.getSeq("memos");
    const db = await openDB(DB_NAME);
    await Promise.all(
      Array.from(db.objectStoreNames, (name) =>
        name === "meta"
          ? db.put(name, "値", "draft:d")
          : db.put(name, name === "images" ? { id: "i", kind: "large" } : { id: "a" }),
      ),
    );
    db.close();
    useFakeTimeouts();
    holdDelete();
    return tab;
  }

  // 全部のストアに残っている数
  async function storedRows(): Promise<number> {
    const left = await openDB(DB_NAME);
    const counts = await Promise.all(Array.from(left.objectStoreNames, (name) => left.count(name)));
    left.close();
    return counts.reduce((sum, count) => sum + count, 0);
  }

  it("ほかの接続が閉じなくても(止められたタブ等)、中身は空にし、決まった長さだけ待って終える", async () => {
    const tab = await openHeldUpTab();
    const yielded = vi.fn();
    tab.onYielded(yielded);
    const deleting = tab.deleteDatabase().then(() => "deleted");
    // 空になるまで、偽の時計を進めずに待つ(vi.waitFor は進めてしまう)
    while ((await storedRows()) > 0);
    await vi.advanceTimersByTimeAsync(DELETE_WAIT_MS - 1);
    expect(await Promise.race([deleting, "waiting"])).toBe("waiting");
    await vi.advanceTimersByTimeAsync(1);
    expect(await deleting).toBe("deleted");
    expect(yielded).not.toHaveBeenCalled();
  });

  it("データベースを開けないまま(前に消すのを待たされた後に読み込み直した等)でも、決まった長さだけ待って、消せなかったことにする", async () => {
    vi.resetModules();
    vi.spyOn(indexedDB, "open").mockImplementationOnce(() => new IDBOpenDBRequest());
    // 読み込むとすぐ開き、待ち始めるため、先に偽の時計にする
    useFakeTimeouts();
    const tab = await import("../db");
    const deleting = tab.deleteDatabase().catch(() => "failed");
    await vi.advanceTimersByTimeAsync(DELETE_WAIT_MS);
    expect(await deleting).toBe("failed");
  });

  it("空にもできず、ほかの接続が閉じなければ、決まった長さだけ待って、消せなかったことにする", async () => {
    const tab = await openHeldUpTab();
    silenceErrors();
    const clearsAgain = failClears();
    const yielded = vi.fn();
    tab.onYielded(yielded);
    const deleting = tab.deleteDatabase().catch(() => "failed");
    await vi.advanceTimersByTimeAsync(DELETE_WAIT_MS);
    expect(await deleting).toBe("failed");
    expect(yielded).toHaveBeenCalledOnce();
    // テストの後の片付けも、ストアを空にするため、戻しておく
    clearsAgain();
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

  // 次に開くのを、待たせる。返す関数で、開けたことを伝える
  function holdNextOpen(): () => void {
    const { open } = indexedDB;
    let request: IDBOpenDBRequest;
    let held = true;
    vi.spyOn(indexedDB, "open").mockImplementationOnce((name, version) => {
      request = open.call(indexedDB, name, version);
      request.addEventListener("success", (e) => {
        if (held) e.stopImmediatePropagation();
      });
      return request;
    });
    const finish = () => {
      if (!held) return;
      held = false;
      request.dispatchEvent(new IDBVersionChangeEvent("success"));
    };
    // 途中で失敗しても、開いたままの接続を残さない(残すと、次のテストがデータベースを消すのを待ち続け、失敗が出ないため)
    onTestFinished(finish);
    return finish;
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
    await expect(tab.getAllMemos()).rejects.toMatchObject({ name: "AbortError" });
    expect(await tab.getAllMemos()).toEqual([memo("a")]);
  });

  it("開くのを待たされたら(ほかのタブが、サインアウトで消すのを待たせている等)、待ちきれなかったという失敗にする。待たされなくなったら、開き直して保存できる", async () => {
    vi.resetModules();
    const finishOpening = holdNextOpen();
    // 読み込むとすぐ開き、待ち始めるため、先に偽の時計にする
    useFakeTimeouts();
    const tab = await import("../db");
    const reading = tab.getAllMemos().catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(OPEN_WAIT_MS - 1);
    expect(await Promise.race([reading, "waiting"])).toBe("waiting");
    await vi.advanceTimersByTimeAsync(1);
    expect(await reading).toBeInstanceOf(tab.OpenTimedOutError);
    await tab.putMemo(memo("a"));
    expect(await tab.getAllMemos()).toEqual([memo("a")]);
    // 遅れて開いた接続は、新しい版を待たせないように閉じる
    const close = vi.spyOn(IDBDatabase.prototype, "close");
    finishOpening();
    await vi.waitFor(() => expect(close).toHaveBeenCalled());
  });

  it("待ちきれなかった後に、開くのに失敗しても、処理されないエラーを残さない(残すと、このテストが失敗する)", async () => {
    vi.resetModules();
    const waiting = new IDBOpenDBRequest();
    vi.spyOn(indexedDB, "open").mockImplementationOnce(() => waiting);
    useFakeTimeouts();
    const tab = await import("../db");
    const reading = tab.getAllMemos().catch(() => "failed");
    await vi.advanceTimersByTimeAsync(OPEN_WAIT_MS);
    expect(await reading).toBe("failed");
    Object.assign(waiting, {
      readyState: "done",
      error: new DOMException("Failed", "UnknownError"),
    });
    waiting.dispatchEvent(new IDBVersionChangeEvent("error"));
  });

  it("譲った後なら、開き直さない(サインアウトで消したデータベースを、作り直さないように)", async () => {
    const tab = await openTab();
    const connection = await connectionUsedBy(tab.use);
    await deleteDB(DB_NAME);
    await closeByBrowser(connection);

    await expect(tab.getAllMemos()).rejects.toThrow();
    expect((await indexedDB.databases()).map(({ name }) => name)).not.toContain(DB_NAME);
  });

  it("閉じられている間にほかのタブがサインアウトしたと分かったら(closeAfterSignOut)、消したデータベースを作り直さない", async () => {
    const tab = await openTab();
    await loseConnection(tab.use);
    await deleteDB(DB_NAME);
    tab.closeAfterSignOut();

    tab.keepUnsaved({ store: "memos", id: "a", text: "打った本文", updatedAt: 10 });
    await expect(tab.getAllMemos()).rejects.toThrow();
    expect((await indexedDB.databases()).map(({ name }) => name)).not.toContain(DB_NAME);
  });

  it("閉じられている間にほかのタブがサインアウトで消し始めたら、譲る。消すのを待つ間に書いても、消したデータベースを作り直さない", async () => {
    const tab = await openTab();
    await loseConnection(tab.use);
    vi.resetModules();
    const signingOut = await import("../db");
    const finishDeleting = holdDelete();
    const deleting = signingOut.deleteDatabase();
    await vi.waitFor(() => expect(tab.isClosed()).toBe(true));

    const open = vi.spyOn(indexedDB, "open");
    tab.keepUnsaved({ store: "memos", id: "a", text: "打った本文", updatedAt: 10 });
    await expect(tab.getAllMemos()).rejects.toThrow();
    expect(open).not.toHaveBeenCalled();
    finishDeleting();
    await deleting;
  });

  it("初めから開けなかったタブも、ほかのタブがサインアウトで消し始めたら、譲る", async () => {
    vi.resetModules();
    failNextOpen();
    const tab = await import("../db");
    await expect(tab.getAllMemos()).rejects.toMatchObject({ name: "AbortError" });
    vi.resetModules();
    const signingOut = await import("../db");
    const finishDeleting = holdDelete();
    const deleting = signingOut.deleteDatabase();
    await vi.waitFor(() => expect(tab.isClosed()).toBe(true));
    finishDeleting();
    await deleting;
  });

  it("開き直せなかった後にこのタブでサインアウトしても、全部消す(サーバだけサインアウトして、端末に残さないように)", async () => {
    const tab = await openTab();
    await loseConnection(tab.use);
    failNextOpen();
    await expect(tab.getAllMemos()).rejects.toMatchObject({ name: "AbortError" });

    await tab.deleteDatabase();
    expect((await indexedDB.databases()).map(({ name }) => name)).not.toContain(DB_NAME);
  });

  it("サインアウトしたと分かったときに、もう開き直していても、閉じて、その後は保存しない", async () => {
    const tab = await openTab();
    await loseConnection(tab.use);
    await tab.use();
    tab.closeAfterSignOut();
    await expect(tab.getAllMemos()).rejects.toThrow();
  });

  it("閉じられている間に新しい版になっていたら、開き直せず、新しい版に譲ったときと同じく知らせる", async () => {
    const tab = await openTab();
    const yielded = vi.fn();
    tab.onYielded(yielded);
    await loseConnection(tab.use);
    await openNewerVersion();
    expect(yielded).not.toHaveBeenCalled();

    await expect(tab.getAllMemos()).rejects.toMatchObject({ name: "VersionError" });
    expect(yielded).toHaveBeenCalledOnce();
    // 開けなかった後にサインアウトを知らされても、処理されないエラーを残さない(残すと、このテストが失敗する)
    tab.closeAfterSignOut();
  });
});
