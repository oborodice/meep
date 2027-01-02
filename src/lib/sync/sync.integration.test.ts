import { deleteDB } from "idb";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { API_TIMEOUT_MS, type ChangesResponse } from "#shared/api";
import { category, remoteCategory } from "#shared/test/categories";
import { silenceErrors } from "#shared/test/console";
import { loseConnection } from "#shared/test/lost-connection";
import { memo, memoImage } from "#shared/test/memo";
import { remoteMemo } from "#shared/test/memos";
import { changes, isPull, sends, server } from "#shared/test/server";
import { MINUTE_MS, SECOND_MS } from "#shared/time";
import { stubBrowser, type Browser, type BrowserOptions } from "../../test/browser";
import { EXPIRED, SIGNED_IN, SIGNED_IN_KEY } from "../auth/signed-in-mark";
import type { LoadedImage } from "../images/loaded-image.svelte";
import { idle, useFakeClock, advanceClock } from "../../test/clock";
import { gate } from "../../test/gate";
import { openNewerVersion } from "../../test/newer-version";

// ブラウザの代わり。テストごとに load で置き直す
let browser: Browser;

// 送った結果を、ほかのタブに知らせる通り道の名前(shared/send.ts)
const RESULT_CHANNEL = "meep-send-result";
// 受け取った結果を、ほかのタブに知らせる通り道の名前(sync.ts)。変えると、更新の途中で並ぶ前の版のタブと、知らせ合わなくなる
const RECEIVE_RESULT_CHANNEL = "meep-receive-result";

// 準備

beforeEach(() => {
  // 送り直し(5秒〜5分)と受け取り(PULL_INTERVAL_MS)の間隔は待てないため、偽の時計で進める
  useFakeClock();
  // sync.ts は、送っている最中か・次の送り直しまでの間等をファイルの中に持つため、テストごとに読み込み直す
  vi.resetModules();
});

// 読み込む処理

// ブラウザの仕組みを置いてから、同期の処理と、それが使う状態・補助を読み込む(読み込み直した同じものを使うため、まとめて読み込む)
async function load(options?: BrowserOptions) {
  browser = stubBrowser(options);
  const helpers = await import("#shared/test/memos");
  return {
    ...(await import("./sync")),
    ...(await import("./sync-status.svelte")),
    ...(await import("../auth/session.svelte")),
    ...(await import("../memos/memos.svelte")),
    ...(await import("../categories/categories.svelte")),
    ...(await import("../images/loaded-image.svelte")),
    ...(await import("#shared/db")),
    ...(await import("../../test/watch.svelte")),
    SYNC_TAG: (await import("#shared/send")).SYNC_TAG,
    getMemo: helpers.getMemo,
    helpers,
    categoryHelpers: await import("#shared/test/categories"),
    imageHelpers: await import("#shared/test/images"),
  };
}

// サーバの応え方

// 受け取りの1ページ。省いたものは、変わったものがないとする(changes)
type Page = Partial<ChangesResponse>;

// 受け取りには page を、送る(PATCH・PUT・DELETE)には status で応える。
// 途中で応えを変えるときは、今の値を返す関数を渡す
function answers(status: number | (() => number) = 204, page: Page | (() => Page) = {}) {
  return (url: string) => {
    if (isPull(url)) return changes(typeof page === "function" ? page() : page);
    return typeof status === "function" ? status() : status;
  };
}

// 受け取りのリクエスト
const pull = (memosSince: number, categoriesSince = 0) =>
  `GET /api/app/changes?categoriesSince=${categoriesSince}&memosSince=${memosSince}`;

// 受け取りのリクエストだけ(受け取った回数を数える)
function pulls(requests: string[]): string[] {
  return requests.filter(isPull);
}

// 送る前に始まった受け取りを作る。受け取りに、開けるまで待たせてから old で応え、開けた後の受け取りには fresh で応える。
// ほかには answers() で応える
function oldPullThenFresh(old: Page, fresh: Page) {
  const pulling = gate();
  let opened = false;
  const sent = server(async (url) => {
    if (!isPull(url)) return answers()(url);
    if (opened) return changes(fresh);
    await pulling.opened;
    return changes(old);
  });
  return {
    sent,
    // 待たせていた受け取りに応える(この後の受け取りには fresh で応える)
    open() {
      opened = true;
      pulling.open();
    },
  };
}

// 読めなかった画像を作る(サーバは、画像に 404 で応えること)
async function failedImage(
  Image: Awaited<ReturnType<typeof load>>["LoadedImage"],
): Promise<LoadedImage> {
  const image = new Image("m", "i", "thumb");
  onTestFinished(() => image.dispose());
  await image.load();
  expect(image.failed).toBe(true);
  return image;
}

// 一定間隔の受け取りのロックが空いているか(ほかのタブが受け持てるか)
async function pollLockFree(): Promise<boolean> {
  const { POLL_LOCK } = await import("./sync");
  return (await navigator.locks.request(POLL_LOCK, { ifAvailable: true }, (lock) => lock)) !== null;
}

describe("送る時機", () => {
  it("開いたとき、前に送り損ねた送信待ちを送る", async () => {
    const sent = server(answers());
    const { startSync, helpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));

    startSync();
    await idle();
    expect(sends(sent.requests())).toEqual(["PATCH /api/app/memos/a"]);
  });

  it("積んだとき、すぐに送る", async () => {
    const sent = server(answers());
    const { startSync, helpers } = await load();
    startSync();
    await idle();

    await helpers.saveMemo(helpers.memo("a"));
    await idle();
    expect(sends(sent.requests())).toEqual(["PATCH /api/app/memos/a"]);
  });

  it("オンラインに戻ったとき、送り直しを待たずに送る", async () => {
    let status = 500;
    const sent = server(answers(() => status));
    silenceErrors();
    const { startSync, helpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));
    startSync();
    await idle();

    status = 204;
    browser.dispatch("online");
    await idle();
    expect(sends(sent.requests())).toEqual(["PATCH /api/app/memos/a", "PATCH /api/app/memos/a"]);
  });

  it("画面に戻ったとき、送り直しを待たずに送る(裏にある間に送り損ねた分)", async () => {
    let status = 500;
    const sent = server(answers(() => status));
    silenceErrors();
    const { startSync, helpers } = await load({ visible: false });
    startSync();
    await helpers.saveMemo(helpers.memo("a"));
    await idle();

    status = 204;
    browser.setVisibility("visible");
    await idle();
    expect(sends(sent.requests())).toEqual(["PATCH /api/app/memos/a", "PATCH /api/app/memos/a"]);
  });

  it("送っている最中に積まれたら、二重には送らず、終わった後にもう一度送る", async () => {
    const sending = gate();
    let inFlight = 0;
    let maxInFlight = 0;
    const sent = server(async (url) => {
      if (isPull(url)) return answers()(url);
      maxInFlight = Math.max(maxInFlight, ++inFlight);
      if (url.endsWith("/a")) await sending.opened;
      inFlight--;
      return 204;
    });
    const { startSync, helpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));
    startSync();
    await idle();

    await helpers.saveMemo(helpers.memo("b"));
    await idle();
    sending.open();
    await idle();
    expect(sends(sent.requests())).toEqual(["PATCH /api/app/memos/a", "PATCH /api/app/memos/b"]);
    expect(maxInFlight).toBe(1);
  });
});

describe("送り直し", () => {
  it("失敗したら記録して5秒後に送り直し、続くたびに間を倍にし、5分で止める", async () => {
    const sent = server(answers(500));
    const error = silenceErrors();
    const { startSync, helpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));
    startSync();
    await idle();
    expect(error).toHaveBeenCalledOnce();

    const delays = [5, 10, 20, 40, 80, 160, 300, 300].map((s) => s * SECOND_MS);
    for (const [i, delay] of delays.entries()) {
      await advanceClock(delay - 1);
      expect(sends(sent.requests())).toHaveLength(i + 1);
      await advanceClock(1);
      expect(sends(sent.requests())).toHaveLength(i + 2);
    }
  });

  it("送れたら、送り直しの間を5秒に戻す", async () => {
    let status = 500;
    const sent = server(answers(() => status));
    silenceErrors();
    const { startSync, helpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));
    startSync();
    await idle();
    await advanceClock(5 * SECOND_MS);
    // ここまでで2回失敗し、次の送り直しは10秒後
    status = 204;
    await advanceClock(10 * SECOND_MS);
    expect(sends(sent.requests())).toHaveLength(3);

    status = 500;
    await helpers.saveMemo(helpers.memo("b"));
    await idle();
    await advanceClock(5 * SECOND_MS);
    expect(sends(sent.requests())).toHaveLength(5);
  });

  it("送り直しの前に別のきっかけで送ったら、前の予約では送らない(予約は1つだけ)", async () => {
    const sent = server(answers(500));
    silenceErrors();
    const { startSync, helpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));
    startSync();
    await idle();
    await advanceClock(4 * SECOND_MS);
    browser.dispatch("online");
    await idle();
    expect(sends(sent.requests())).toHaveLength(2);
    await advanceClock(SECOND_MS);
    expect(sends(sent.requests())).toHaveLength(2);
  });
});

describe("応えないサーバ", () => {
  // 応えないまま止まった通信(回線を切り替えた直後等)。送る(PATCH・PUT・DELETE)は1回目だけ応えない
  function stalledOnce() {
    let stalled = false;
    return server((url) => {
      if (isPull(url) || stalled) return answers()(url);
      stalled = true;
      return new Promise<never>(() => {});
    });
  }

  it("送るのに応えなくても、決まった時間で失敗として記録し、ロックを手放して送り直す", async () => {
    const sent = stalledOnce();
    const error = silenceErrors();
    const { startSync, getOutbox, helpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));
    startSync();
    await idle();

    await advanceClock(API_TIMEOUT_MS - 1);
    expect(error).not.toHaveBeenCalled();
    await advanceClock(1);
    expect(error).toHaveBeenCalledOnce();
    await advanceClock(5 * SECOND_MS);
    expect(sends(sent.requests())).toHaveLength(2);
    expect(await getOutbox()).toEqual([]);
  });

  it("受け取りに応えなくても、同期ボタンは決まった時間で終わり、できなかったとする(サインアウトが待ち続けないように)", async () => {
    const sent = server((url) => (isPull(url) ? new Promise<never>(() => {}) : 204));
    silenceErrors();
    const { syncNow, helpers } = await load();
    const done = syncNow();
    await idle();
    await advanceClock(API_TIMEOUT_MS);
    expect(await done).toBe("notReceived");

    // 受け取りで持っていた送るロックも手放している(送れる)
    await helpers.saveMemo(helpers.memo("a"));
    const { sendAll } = await import("#shared/send");
    await sendAll();
    expect(sends(sent.requests())).toEqual(["PATCH /api/app/memos/a"]);
  });
});

describe("ほかのタブが、送るロックを持ったまま止まったとき", () => {
  // どう数えるかは、send-lock.integration.test.ts で確かめている
  it.each([
    ["送る", (_: unknown, save: () => Promise<void>) => save()],
    ["受け取る", (focus: () => void) => focus()],
  ])("%sのを長く待っていると分かる", async (_, start) => {
    server(answers());
    const { startSync, syncStatus, helpers } = await load();
    const { LONG_WAIT_MS } = await import("./send-lock");
    const { withSendLock } = await import("#shared/send");
    startSync();
    await idle();
    const otherTab = gate();
    const held = withSendLock(() => otherTab.opened);
    await start(
      () => browser.dispatch("focus"),
      () => helpers.saveMemo(helpers.memo("a")),
    );
    await idle();
    await advanceClock(LONG_WAIT_MS);
    expect(syncStatus.waitingLong).toBe(true);
    // 後片付け。手放さないと、待っている処理が次のテストまで残る
    otherTab.open();
    await held;
    await idle();
  });
});

describe("受け取る", () => {
  it("送り終えてから受け取り、端末と画面に反映し、ほかのタブにも知らせる", async () => {
    const { startSync, memos, getSeq, helpers } = await load();
    const sent = server(answers(204, { memos: [helpers.remoteMemo("x")], memosSeq: 7 }));
    await helpers.saveMemo(helpers.memo("a"));

    startSync();
    await idle();
    expect(sent.requests()).toEqual(["PATCH /api/app/memos/a", pull(0)]);
    expect(await getSeq("memos")).toBe(7);
    expect(memos.list.map((memo) => memo.id)).toEqual(["x"]);
    expect(browser.otherTabs.posted).toContainEqual({ saved: ["x"], deleted: [] });
  });

  it("カテゴリも、メモと1回のリクエストで受け取り、端末と画面に反映し、ほかのタブにも知らせる。番号はメモと別に覚え、次はそこから受け取る", async () => {
    const { startSync, getSeq, getAllCategories, categories, categoryHelpers, PULL_INTERVAL_MS } =
      await load();
    const sent = server(
      answers(204, {
        memosSeq: 3,
        categories: [categoryHelpers.remoteCategory("c")],
        categoriesSeq: 5,
      }),
    );

    startSync();
    await idle();
    expect(await getAllCategories()).toEqual([categoryHelpers.category("c")]);
    expect(categories.list).toEqual([categoryHelpers.category("c")]);
    expect(browser.otherTabs.posted).toContainEqual({ saved: ["c"], deleted: [] });
    expect(await getSeq("categories")).toBe(5);
    expect(await getSeq("memos")).toBe(3);

    await advanceClock(PULL_INTERVAL_MS);
    expect(pulls(sent.requests())).toEqual([pull(0), pull(3, 5)]);
  });

  it("一緒に届いたカテゴリを、中のメモより先に画面に出す(カテゴリのないメモとして出ないように)", async () => {
    const { startSync, memos, categories, helpers, categoryHelpers, watch, flushSync } =
      await load();
    server(
      answers(204, {
        categories: [categoryHelpers.remoteCategory("c")],
        categoriesSeq: 1,
        memos: [{ ...helpers.remoteMemo("x"), categoryId: "c" }],
        memosSeq: 2,
      }),
    );
    const seen = watch(() => [categories.list.length, memos.list.length]);
    startSync();
    await idle();
    flushSync();
    expect(seen).not.toContainEqual([0, 1]);
    expect(seen.at(-1)).toEqual([1, 1]);
  });

  it("送っている最中に受け取るきっかけが来たら、送り終えるまで受け取らず、待つ間も receiving を立てる(受け取っても、送る前の中身かもしれず捨てるだけのため)", async () => {
    const sendingA = gate();
    const { startSync, syncStatus, helpers } = await load();
    const sent = server(async (url) => {
      if (!isPull(url)) await sendingA.opened;
      return answers()(url);
    });
    await helpers.saveMemo(helpers.memo("a"));
    startSync();
    await idle();
    browser.dispatch("focus");
    await idle();
    expect(syncStatus.receiving).toBe(true);
    expect(sent.requests()).toEqual(["PATCH /api/app/memos/a"]);

    sendingA.open();
    await idle();
    expect(pulls(sent.requests())).toHaveLength(1);
  });

  it("受け取っている間は、ほかのタブ(・Service Worker)も送らない。受け取り終えてから送る(送ったばかりの中身を、送る前の中身で上書きしないように)", async () => {
    // ほかのタブ(先に読み込む。同じブラウザのロックを使う)
    const otherTab = await load();
    vi.resetModules();
    const { startSync, getMemo, getSeq, helpers } = await load();
    const { sent, open } = oldPullThenFresh(
      { memos: [helpers.remoteMemo("a", "古い")], memosSeq: 5 },
      { memos: [helpers.remoteMemo("a", "直した")], memosSeq: 6 },
    );
    startSync();
    await idle();

    // ほかのタブで直して、送ろうとする
    await otherTab.helpers.saveMemo(otherTab.helpers.memo("a", "直した"));
    otherTab.startSync();
    await idle();
    expect(sends(sent.requests())).toEqual([]);

    open();
    await idle();
    expect(sends(sent.requests())).toEqual(["PATCH /api/app/memos/a"]);
    expect((await getMemo("a"))?.body).toBe("直した");
    expect(await getSeq("memos")).toBe(6);
  });

  it("受け取りの途中で止めたら(サインアウト)、受け取り直さない", async () => {
    const pulling = gate();
    const { startSync, pauseSync, helpers } = await load();
    const sent = server(async (url) => {
      if (isPull(url)) await pulling.opened;
      return answers()(url);
    });
    startSync();
    await idle();
    await helpers.saveMemo(helpers.memo("a"));
    await idle();

    const paused = pauseSync();
    pulling.open();
    await paused;
    expect(pulls(sent.requests())).toHaveLength(1);
  });

  it("閉じる前に外した画像は、受け取り終えてから外す。その間にほかの端末で付いた画像は残す", async () => {
    const [i1, i2, added] = ["i1", "i2", "added"].map(memoImage);
    const { syncNow, memos, getMemo, helpers } = await load();
    const sent = server(
      answers(204, {
        memos: [{ ...helpers.remoteMemo("a"), images: [i1, i2, added] }],
        memosSeq: 1,
      }),
    );
    await helpers.saveMemoSent({ ...helpers.memo("a"), images: [i1, i2] });
    localStorage.setItem("meep:removed-images", JSON.stringify({ memoId: "a", ids: ["i2"] }));
    await memos.load();
    expect(sends(sent.requests())).toEqual([]);
    await syncNow();
    await idle();
    expect((await getMemo("a"))!.images).toEqual([i1, added]);
  });

  describe("画像を外した後の本文を、保存し終えずに閉じて、時間がたってから開いたとき", () => {
    // 外した画像(i1)が付いたままのメモ(本文は body)と、保存し終えなかった本文(text)がある。
    // leftBy: 本文を残したのが、この画面を開く前に閉じた画面か、開いた後に閉じたほかのタブか
    async function reopened(body: string, text: string, leftBy: "前の画面" | "ほかのタブ") {
      const loaded = await load();
      const { memos, helpers, keepUnsaved } = loaded;
      server(answers());
      await helpers.saveMemoSent({ ...helpers.memo("a", body), images: [memoImage("i1")] });
      localStorage.setItem("meep:removed-images", JSON.stringify({ memoId: "a", ids: ["i1"] }));
      const keep = () => keepUnsaved({ store: "memos", id: "a", text, updatedAt: 1 });
      // 重ねずに残る、ほかのメモの文字と、取り違えないかも見る
      await helpers.saveMemoSent(helpers.memo("0"));
      memos.useCard("0");
      keepUnsaved({ store: "memos", id: "0", text: "ほかのメモの文字", updatedAt: 1 });
      vi.setSystemTime(2 * MINUTE_MS);
      if (leftBy === "前の画面") keep();
      await memos.load();
      if (leftBy === "ほかのタブ") keep();
      const stored = async () => {
        await idle();
        const { body, images } = (await loaded.getMemo("a"))!;
        return [body, images.map(({ id }) => id)];
      };
      const shown = () => memos.list.find(({ id }) => id === "a")!.images.map(({ id }) => id);
      return { ...loaded, stored, shown };
    }

    it("画像だけだったメモに書いていれば、画像を隠したまま待ち、本文だけのメモにする", async () => {
      const { syncNow, stored, shown } = await reopened("", "書いた", "前の画面");
      expect(shown()).toEqual([]);
      await syncNow();
      expect(await stored()).toEqual(["書いた", []]);
    });

    it.each([
      ["本文のあるメモの本文", "前の画面", "本文"],
      ["本文のあるメモの本文", "ほかのタブ", "本文"],
      ["画像だけだったメモに書いた本文", "前の画面", ""],
    ] as const)(
      "%sを消していれば、中身がその画像だけになるため、付けたままにする(閉じたのは%s)",
      async (_, leftBy, body) => {
        const { syncNow, stored, shown } = await reopened(body, "", leftBy);
        await syncNow();
        expect(await stored()).toEqual(["", ["i1"]]);
        expect(shown()).toEqual(["i1"]);
      },
    );

    it.each(["前の画面", "ほかのタブ"] as const)(
      "本文を消していて、カードを使っている間に受け取っても、画像を失わない(閉じたのは%s)",
      async (leftBy) => {
        const { syncNow, memos, stored } = await reopened("本文", "", leftBy);
        const release = memos.useCard("a");
        await idle();
        await syncNow();
        expect(await stored()).toEqual(["本文", ["i1"]]);
        // 本文が、前の画面のものなら外すのをやめていて、後から残されたものなら、重なるまで待っている
        expect(memos.removalWaits).toBe(leftBy === "ほかのタブ");
        release();
        await idle();
        await syncNow();
        expect(await stored()).toEqual(["", ["i1"]]);
      },
    );
  });

  describe("何ページにも分かれているとき", () => {
    // 1ページに1件ずつ、古い順(m1・m2・m3)に返すサーバ。since(もう受け取ったページの数)のページを返す前に before を待つ。
    // 端末と画面には、初めのページで消される old がある
    async function threePages(before: (since: number) => unknown = () => {}) {
      const loaded = await load();
      const { helpers } = loaded;
      await helpers.saveMemoSent({ ...helpers.memo("old"), createdAt: 0 });
      await loaded.memos.load();
      const deleted = { ...helpers.remoteMemo("old"), deletedAt: 1 };
      const page = (since: number): Page => {
        const next = { ...helpers.remoteMemo(`m${since + 1}`), createdAt: since + 1 };
        return since < 3
          ? { memos: since === 0 ? [next, deleted] : [next], memosSeq: since + 1, more: since < 2 }
          : { memosSeq: since };
      };
      const sent = server(async (url) => {
        if (!isPull(url)) return answers()(url);
        const since = Number(new URL(url, "http://meep.test").searchParams.get("memosSince"));
        await before(since);
        return changes(page(since));
      });
      const list = () => loaded.memos.list.map(({ id }) => id);
      const stored = async () => (await loaded.getAllMemos()).map(({ id }) => id);
      return { ...loaded, sent, list, stored };
    }

    it("続きがなくなるまで受け取り、1ページごとに端末に書いてほかのタブに知らせ、このタブの画面には、終わってから1度に出す", async () => {
      const last = gate();
      const { startSync, getSeq, sent, list, stored } = await threePages((since) =>
        since === 2 ? last.opened : undefined,
      );
      startSync();
      await idle();
      expect(await stored()).toEqual(["m1", "m2"]);
      expect(await getSeq("memos")).toBe(2);
      expect(browser.otherTabs.postedTo("meep-memos")).toEqual([
        { saved: ["m1"], deleted: ["old"] },
        { saved: ["m2"], deleted: [] },
      ]);
      expect(list()).toEqual([]);

      last.open();
      await idle();
      expect(list()).toEqual(["m3", "m2", "m1"]);
      expect(sent.requests()).toEqual([0, 1, 2].map((since) => pull(since)));
    });

    it("途中で切れたら、受け取れなかったとし、端末に書いた分は画面に出して、次は続きから受け取る", async () => {
      silenceErrors();
      let cut = true;
      const { syncNow, syncStatus, memos, hasReceived, sent, list } = await threePages((since) => {
        if (since === 2 && cut) throw new TypeError("切れた");
      });
      syncStatus.showResult("notReceived");
      expect(await syncNow()).toBe("notReceived");
      // 途中まで受け取れても、できなかった結果は消さない
      expect(syncStatus.result).toBe("failed");
      expect(list()).toEqual(["m2", "m1"]);
      await idle();
      expect(memos.received).toBe(false);
      // 読み込み直しても、まだと分かる
      expect(await hasReceived("memos")).toBe(false);

      cut = false;
      expect(await syncNow()).toBe("done");
      expect(list()).toEqual(["m3", "m2", "m1"]);
      await idle();
      expect(memos.received).toBe(true);
      expect(pulls(sent.requests())).toEqual([pull(0), pull(1), pull(2), pull(2)]);
    });

    it("失敗した後、続きのページが届き始めたら、受け取り終える前でも、失敗したままとしない", async () => {
      silenceErrors();
      let cut = true;
      const last = gate();
      const { syncNow, syncStatus } = await threePages((since) => {
        if (since === 1 && cut) throw new TypeError("切れた");
        if (since === 2) return last.opened;
      });
      await syncNow();
      expect(syncStatus.receiveFailing).toBe(true);

      cut = false;
      const done = syncNow();
      await idle();
      expect(syncStatus.receiveFailing).toBe(false);
      last.open();
      await done;
    });

    it("続きのページの間も、receiving を立てておく", async () => {
      const seen: boolean[] = [];
      const loaded = await threePages(() => {
        seen.push(loaded.syncStatus.receiving);
      });
      await loaded.syncNow();
      expect(seen).toEqual([true, true, true]);
      expect(loaded.syncStatus.receiving).toBe(false);
    });

    it("受け取り終える前に書いたメモも、次のページの前に送る", async () => {
      const second = gate();
      const { startSync, sent, helpers } = await threePages((since) =>
        since === 1 ? second.opened : undefined,
      );
      startSync();
      await idle();
      await helpers.saveMemo(helpers.memo("a"));
      second.open();
      await idle();
      const requests = sent.requests();
      const send = requests.indexOf("PATCH /api/app/memos/a");
      expect(send).toBeGreaterThan(requests.indexOf(pull(1)));
      expect(send).toBeLessThan(requests.indexOf(pull(2)));
    });

    it("途中で止めたら(サインアウト)、続きを受け取らず、できなかったとする", async () => {
      const first = gate();
      const { syncNow, pauseSync, sent } = await threePages(() => first.opened);
      const done = syncNow();
      await idle();
      const paused = pauseSync();
      first.open();
      await paused;
      expect(await done).toBe("notReceived");
      expect(pulls(sent.requests())).toEqual([pull(0)]);
    });
  });

  it("前回受け取った番号から受け取る", async () => {
    let seq = 7;
    const sent = server(answers(204, () => ({ memosSeq: seq })));
    const { startSync, PULL_INTERVAL_MS } = await load();
    startSync();
    await idle();

    seq = 9;
    await advanceClock(PULL_INTERVAL_MS);
    await advanceClock(PULL_INTERVAL_MS);
    expect(pulls(sent.requests())).toEqual([pull(0), pull(7), pull(9)]);
  });

  it("画面を開いている間は一定間隔で受け取り、裏に回ったら止め、戻ったら再開する", async () => {
    const sent = server(answers());
    const { startSync, PULL_INTERVAL_MS } = await load();
    startSync();
    await idle();
    const first = pulls(sent.requests()).length;

    await advanceClock(PULL_INTERVAL_MS - 1);
    expect(pulls(sent.requests())).toHaveLength(first);
    await advanceClock(1);
    expect(pulls(sent.requests())).toHaveLength(first + 1);

    browser.setVisibility("hidden");
    await advanceClock(60 * SECOND_MS);
    expect(pulls(sent.requests())).toHaveLength(first + 1);

    // 戻ったときは、送り終えたときにも受け取るため、その分を除いて数える
    browser.setVisibility("visible");
    await idle();
    const back = pulls(sent.requests()).length;
    await advanceClock(PULL_INTERVAL_MS);
    expect(pulls(sent.requests())).toHaveLength(back + 1);
  });

  it("ウィンドウを選んだら、次の一定間隔の受け取りを待たずに受け取る(ほかのアプリに移っていて、タブが見えたまま戻ってきたとき)", async () => {
    const sent = server(answers());
    const { startSync } = await load();
    startSync();
    await idle();
    const first = pulls(sent.requests()).length;

    browser.dispatch("focus");
    await idle();
    expect(pulls(sent.requests())).toHaveLength(first + 1);
  });

  it("裏で開いたときは、一定間隔では受け取らない", async () => {
    const sent = server(answers());
    const { startSync } = await load({ visible: false });
    startSync();
    await idle();
    const first = pulls(sent.requests()).length;

    await advanceClock(60 * SECOND_MS);
    expect(pulls(sent.requests())).toHaveLength(first);
  });

  it("一定間隔で受け取るのは、表にあるタブのうち1つだけ。そのタブが裏に回ったら、ほかのタブが代わる", async () => {
    const sent = server(answers());
    const { startSync, POLL_LOCK, PULL_INTERVAL_MS } = await load();
    // ほかのタブが、先に一定間隔の受け取りを受け持っている
    const otherTab = gate();
    const otherTabHolds = navigator.locks.request(POLL_LOCK, () => otherTab.opened);
    startSync();
    await idle();
    const first = pulls(sent.requests()).length;

    await advanceClock(60 * SECOND_MS);
    expect(pulls(sent.requests())).toHaveLength(first);

    // ほかのタブが裏に回る(閉じる)と、このタブが代わる
    otherTab.open();
    await otherTabHolds;
    await idle();
    await advanceClock(PULL_INTERVAL_MS);
    expect(pulls(sent.requests())).toHaveLength(first + 1);
    // 代わったこのタブも、1つだけが持てる形でロックを持つ(分け合える形で頼むと、表のタブがどれも受け取りに行く)
    const { held } = await navigator.locks.query();
    expect(held).toMatchObject([{ name: POLL_LOCK, mode: "exclusive" }]);

    // このタブが裏に回ると、ほかのタブが受け持てる
    browser.setVisibility("hidden");
    await idle();
    expect(await pollLockFree()).toBe(true);
  });

  it("オフラインと分かっているときは、受け取らない", async () => {
    const sent = server(answers());
    const { startSync, syncStatus } = await load({ onLine: false });
    startSync();
    // 一定間隔の受け取りが始まってから、時計を進める(ロックが取れる前に進めると、1度も回ってこないため)
    await idle();
    await advanceClock(60 * SECOND_MS);
    expect(pulls(sent.requests())).toEqual([]);
    expect(syncStatus.receiving).toBe(false);
  });

  it("受け取りの最中は、重ねて受け取らない", async () => {
    const pulling = gate();
    const sent = server(async (url) => {
      if (isPull(url)) await pulling.opened;
      return answers()(url);
    });
    const { startSync, PULL_INTERVAL_MS } = await load();
    startSync();
    await idle();

    await advanceClock(PULL_INTERVAL_MS);
    expect(pulls(sent.requests())).toHaveLength(1);
    // 後片付け。開けないと、受け取りが終わらないまま残る
    pulling.open();
    await idle();
  });

  it("失敗したら記録だけして、次のきっかけで受け取り直す", async () => {
    let failing = true;
    const sent = server((url) =>
      failing && isPull(url) ? 500 : answers(204, { memosSeq: 3 })(url),
    );
    const error = silenceErrors();
    const { startSync, getSeq, PULL_INTERVAL_MS } = await load();
    startSync();
    await idle();
    expect(error).toHaveBeenCalledOnce();

    failing = false;
    await advanceClock(PULL_INTERVAL_MS);
    expect(pulls(sent.requests())).toHaveLength(2);
    expect(await getSeq("memos")).toBe(3);
  });

  it("受け取れたら、読めなかった画像の読み直しを頼む(受け取れなかったときは、すぐには頼まない)", async () => {
    let failing = true;
    // 画像は、まだサーバにない(読めなかったことになる)
    server((url) =>
      url.includes("/images/") ? 404 : failing && isPull(url) ? 500 : answers()(url),
    );
    silenceErrors();
    const { startSync, LoadedImage, PULL_INTERVAL_MS } = await load();
    const image = await failedImage(LoadedImage);
    startSync();
    await idle();
    expect(image.retries).toBe(0);

    failing = false;
    await advanceClock(PULL_INTERVAL_MS);
    expect(image.retries).toBe(1);
  });

  it("ほかのタブが一定間隔の受け取りを受け持っていても、表にある間は、画像の読み直しを一定間隔で頼む。裏に回ったら止める", async () => {
    const sent = server((url) => (url.includes("/images/") ? 404 : answers()(url)));
    silenceErrors();
    const { startSync, LoadedImage, POLL_LOCK, IMAGE_RETRY_MS } = await load();
    const otherTab = gate();
    onTestFinished(() => otherTab.open());
    void navigator.locks.request(POLL_LOCK, () => otherTab.opened);
    const image = await failedImage(LoadedImage);
    startSync();
    await idle();
    expect(image.retries).toBe(1);
    const first = pulls(sent.requests()).length;

    await advanceClock(IMAGE_RETRY_MS - 1);
    expect(image.retries).toBe(1);
    await advanceClock(1);
    expect(image.retries).toBe(2);
    expect(pulls(sent.requests())).toHaveLength(first);

    browser.setVisibility("hidden");
    await advanceClock(2 * IMAGE_RETRY_MS);
    expect(image.retries).toBe(2);
  });

  it("オフラインの間も、画像の読み直しを一定間隔で頼む(ほかのタブが端末に残した画像は、通信せずに読めるため)", async () => {
    server((url) => (url.includes("/images/") ? 404 : answers()(url)));
    silenceErrors();
    const { startSync, LoadedImage, IMAGE_RETRY_MS } = await load({ onLine: false });
    const image = await failedImage(LoadedImage);
    startSync();
    await idle();
    expect(image.retries).toBe(0);
    await advanceClock(IMAGE_RETRY_MS);
    expect(image.retries).toBe(1);
  });

  it("サーバが失敗を返す間(500)も、画像の読み直しを一定間隔で頼む(ほかのタブが端末に残した画像は、通信せずに読めるため)", async () => {
    server((url) => (url.includes("/images/") ? 404 : 500));
    silenceErrors();
    const { startSync, LoadedImage, PULL_INTERVAL_MS, IMAGE_RETRY_MS, helpers } = await load();
    const image = await failedImage(LoadedImage);
    await helpers.saveMemo(helpers.memo("a"));
    startSync();
    await idle();
    expect(image.retries).toBe(0);
    // 送るのも受け取るのも失敗してから、読み直しの時刻にする
    await advanceClock(PULL_INTERVAL_MS);
    await advanceClock(IMAGE_RETRY_MS - PULL_INTERVAL_MS);
    expect(image.retries).toBe(1);
  });

  it.each([
    ["サインインが要る(401)", 401],
    ["画面が古い(409)", 409],
  ])("%s間は、画像の読み直しを頼まない(読めないため)", async (_, status) => {
    server((url) => (url.includes("/images/") ? 404 : status));
    silenceErrors();
    const { startSync, LoadedImage, IMAGE_RETRY_MS } = await load();
    const image = await failedImage(LoadedImage);
    startSync();
    await idle();
    await advanceClock(2 * IMAGE_RETRY_MS);
    expect(image.retries).toBe(0);
  });

  it("画像の読み直しは、止めている間(pauseSync)は頼まず、再開・表に戻した後は、また1つの間隔で頼む", async () => {
    server((url) => (url.includes("/images/") ? 404 : answers()(url)));
    silenceErrors();
    const { startSync, pauseSync, resumeSync, LoadedImage, IMAGE_RETRY_MS } = await load();
    const image = await failedImage(LoadedImage);
    startSync();
    await idle();
    await pauseSync();
    const paused = image.retries;
    await advanceClock(2 * IMAGE_RETRY_MS);
    expect(image.retries).toBe(paused);

    // 表にあるまま、続けて再開しても、間隔は増えない
    resumeSync();
    resumeSync();
    await idle();
    const resumed = image.retries;
    await advanceClock(IMAGE_RETRY_MS);
    expect(image.retries).toBe(resumed + 1);

    browser.setVisibility("hidden");
    browser.setVisibility("visible");
    await idle();
    const back = image.retries;
    await advanceClock(IMAGE_RETRY_MS);
    expect(image.retries).toBe(back + 1);
  });

  it("一定間隔で画像の読み直しを頼むのは、決まった時間が空いたときだけ。ウィンドウを選んだときは、受け取れたらすぐ頼む", async () => {
    server((url) => (url.includes("/images/") ? 404 : answers()(url)));
    silenceErrors();
    const { startSync, LoadedImage, PULL_INTERVAL_MS, IMAGE_RETRY_MS } = await load();
    const image = await failedImage(LoadedImage);
    startSync();
    await idle();
    expect(image.retries).toBe(1);

    for (let waited = PULL_INTERVAL_MS; waited < IMAGE_RETRY_MS; waited += PULL_INTERVAL_MS)
      await advanceClock(PULL_INTERVAL_MS);
    expect(image.retries).toBe(1);
    await advanceClock(PULL_INTERVAL_MS);
    expect(image.retries).toBe(2);

    browser.dispatch("focus");
    await idle();
    expect(image.retries).toBe(3);
  });

  it("一定間隔の受け取りの最中にウィンドウを選んだら、その受け取りの終わりに、画像の読み直しを頼む", async () => {
    const pulling = gate();
    let held = false;
    const sent = server(async (url) => {
      if (url.includes("/images/")) return 404;
      if (held && isPull(url)) await pulling.opened;
      return answers()(url);
    });
    silenceErrors();
    const { startSync, LoadedImage, PULL_INTERVAL_MS } = await load();
    const image = await failedImage(LoadedImage);
    startSync();
    await idle();
    expect(image.retries).toBe(1);

    held = true;
    await advanceClock(PULL_INTERVAL_MS);
    browser.dispatch("focus");
    await idle();
    expect(image.retries).toBe(1);

    pulling.open();
    await idle();
    expect(pulls(sent.requests())).toHaveLength(2);
    expect(image.retries).toBe(2);
  });

  it("受け取れたら、同期ボタンのできなかった結果を消す(自動で受け取ったときも)", async () => {
    let failing = true;
    server((url) => (failing && isPull(url) ? 500 : answers()(url)));
    silenceErrors();
    const { startSync, syncStatus, PULL_INTERVAL_MS } = await load();
    syncStatus.showResult("notReceived");
    startSync();
    await idle();
    expect(syncStatus.result).toBe("failed");

    failing = false;
    await advanceClock(PULL_INTERVAL_MS);
    expect(syncStatus.result).toBe(null);
  });
});

it("受け取りの最中は receiving を立て、終わりまで受け取れても、失敗しても下ろす", async () => {
  silenceErrors();
  let pullStatus = 200;
  const pull = gate();
  server(async (url) => {
    if (!isPull(url)) return answers()(url);
    await pull.opened;
    return pullStatus === 200 ? answers()(url) : pullStatus;
  });
  const { syncNow, syncStatus } = await load();
  const done = syncNow();
  await idle();
  expect(syncStatus.receiving).toBe(true);
  pull.open();
  await done;
  expect(syncStatus.receiving).toBe(false);

  pullStatus = 500;
  expect(await syncNow()).toBe("notReceived");
  expect(syncStatus.receiving).toBe(false);
});

// 残し方・重ね方は shared/db/unsaved.ts、いつ打ったものを受け取るまで待つかは take-up-just-typed.ts のテストで確かめている
describe("前の画面が保存し終えずに残した文字", () => {
  // 送り終えたメモ a に、残した文字を置く
  async function loadWithUnsaved() {
    const loaded = await load();
    await loaded.helpers.saveMemoSent(loaded.helpers.memo("a"));
    await loaded.memos.load();
    loaded.keepUnsaved({ store: "memos", id: "a", text: "残した文字", updatedAt: 1 });
    return loaded;
  }

  it("受け取り終えたら重ね、一覧に出して送る。受け取れない間は、残しておく(ほかの端末で直しているかもしれないため)", async () => {
    silenceErrors();
    let pullStatus = 500;
    const sent = server((url) => (isPull(url) && pullStatus !== 200 ? pullStatus : answers()(url)));
    const { startSync, memos, PULL_INTERVAL_MS } = await loadWithUnsaved();
    startSync();
    await idle();
    expect(memos.list.map((memo) => memo.body)).toEqual(["a"]);

    pullStatus = 200;
    await advanceClock(PULL_INTERVAL_MS);
    expect(memos.list.map((memo) => memo.body)).toEqual(["残した文字"]);
    expect(sends(sent.requests())).toEqual(["PATCH /api/app/memos/a"]);
  });

  it("残した文字を読めなくても、受け取れなかったことにはしない", async () => {
    silenceErrors();
    server(answers());
    const { syncNow, syncStatus, memos } = await loadWithUnsaved();
    vi.spyOn(memos, "takeUpUnsaved").mockRejectedValue(new Error("Failed to read"));
    expect(await syncNow()).toBe("done");
    expect(syncStatus.receiveFailing).toBe(false);
  });

  it("空にして離れたまま消し終えなかったメモは、受け取り終えたら消す", async () => {
    server(answers());
    const { startSync, memos, helpers, keepUnsaved } = await load();
    await helpers.saveMemoSent(helpers.memo("a", ""));
    await memos.load();
    keepUnsaved({ store: "memos", id: "a", updatedAt: 1, leftEmpty: true });
    startSync();
    await idle();
    expect(memos.list).toEqual([]);
  });

  it("空にしたことをまだ送れていなければ、受け取っても消さず、送り終えて受け取り直してから消す", async () => {
    silenceErrors();
    let patchStatus = 500;
    const sent = server((url) => (isPull(url) ? answers()(url) : patchStatus));
    const { startSync, PULL_INTERVAL_MS, memos, helpers, keepUnsaved } = await load();
    await helpers.saveMemo(helpers.memo("a", ""));
    await memos.load();
    keepUnsaved({ store: "memos", id: "a", updatedAt: 1, leftEmpty: true });
    startSync();
    await idle();
    browser.dispatch("focus");
    await idle();
    expect(pulls(sent.requests())).toHaveLength(1);
    expect(memos.list.map((memo) => memo.id)).toEqual(["a"]);

    patchStatus = 204;
    await advanceClock(PULL_INTERVAL_MS);
    expect(memos.list).toEqual([]);
    expect(sends(sent.requests()).at(-1)).toBe("DELETE /api/app/memos/a");
  });

  it("カテゴリの名前も、受け取った後に重ねる", async () => {
    server(answers());
    const { startSync, categories, categoryHelpers, keepUnsaved } = await load();
    await categoryHelpers.saveCategorySent(categoryHelpers.category("c"));
    await categories.load();
    keepUnsaved({ store: "categories", id: "c", text: "残した名前", updatedAt: 1 });
    startSync();
    await idle();
    expect(categories.get("c")?.name).toBe("残した名前");
  });
});

describe("受け取りの失敗(receiveFailing)", () => {
  it("受け取れなかったら立て、送れても下ろさず、次に受け取れたら下ろす", async () => {
    silenceErrors();
    let pullStatus = 500;
    server((url) => (isPull(url) && pullStatus !== 200 ? pullStatus : answers()(url)));
    const { syncNow, syncStatus, helpers, watch, flushSync } = await load();
    expect(syncStatus.receiveFailing).toBe(false);
    await syncNow();
    expect(syncStatus.receiveFailing).toBe(true);

    await helpers.saveMemo(helpers.memo("a"));
    const seen = watch(() => syncStatus.receiveFailing);
    expect(await syncNow()).toBe("notReceived");
    flushSync();
    expect(seen).toEqual([true]);

    pullStatus = 200;
    await syncNow();
    expect(syncStatus.receiveFailing).toBe(false);
  });

  it("届いても端末に書けない間は、立てたまま、一瞬も下ろさない(受け取るたびに、文言がちらつかないように)", async () => {
    silenceErrors();
    server(answers());
    const { syncNow, syncStatus, watch, flushSync, helpers } = await load();
    helpers.failMemoWrites();
    await syncNow();
    const seen = watch(() => syncStatus.receiveFailing);
    await syncNow();
    flushSync();
    expect(seen).toEqual([true]);
  });

  it.each([401, 409])("利用者の操作を待つとき(%d)は立てない", async (status) => {
    server((url) => (isPull(url) ? status : answers()(url)));
    const { syncNow, syncStatus } = await load();
    expect(await syncNow()).toBe("notReceived");
    expect(syncStatus.receiveFailing).toBe(false);
  });
});

describe("長く受け取れていないか(receiveFailingLong)", () => {
  // 受け取り終えた後に、受け取りが失敗し始めた端末。一定間隔の受け取りが失敗し、あと1回で長いとするところまで進める。
  // answer で、この後の受け取りの応え方を変える
  async function almostLong() {
    silenceErrors();
    let status = 200;
    server((url) => (isPull(url) && status !== 200 ? status : answers()(url)));
    const loaded = await load();
    const { startSync, PULL_INTERVAL_MS, RECEIVE_FAILING_LONG_MS } = loaded;
    startSync();
    await idle();
    status = 500;
    // 1回目に失敗してから数える
    await advanceClock(PULL_INTERVAL_MS);
    for (let ms = PULL_INTERVAL_MS; ms < RECEIVE_FAILING_LONG_MS; ms += PULL_INTERVAL_MS)
      await advanceClock(PULL_INTERVAL_MS);
    expect(loaded.syncStatus.receiveFailingLong).toBe(false);
    return {
      ...loaded,
      answer: (next: number) => void (status = next),
      nextPull: () => advanceClock(PULL_INTERVAL_MS),
    };
  }

  it("失敗したまま、決めた長さがたったら立て、受け取れたら下ろし、画面に伝わる", async () => {
    const { syncStatus, answer, nextPull, watch, flushSync } = await almostLong();
    const seen = watch(() => syncStatus.receiveFailingLong);
    await nextPull();
    flushSync();
    expect(seen).toEqual([false, true]);
    answer(200);
    await nextPull();
    flushSync();
    expect(seen).toEqual([false, true, false]);
  });

  it("途中で1度でも受け取れたら、初めから数え直す", async () => {
    const { syncStatus, answer, nextPull } = await almostLong();
    answer(200);
    await nextPull();
    answer(500);
    await nextPull();
    await nextPull();
    expect(syncStatus.receiveFailing).toBe(true);
    expect(syncStatus.receiveFailingLong).toBe(false);
  });

  it("初めての受け取りの間は数えない", async () => {
    silenceErrors();
    let status = 500;
    server((url) => (isPull(url) && status !== 200 ? status : answers()(url)));
    const { startSync, syncStatus, memos, watch, flushSync, ...rest } = await load();
    const seen = watch(() => syncStatus.receiveFailingLong);
    startSync();
    await idle();
    for (let ms = 0; ms <= rest.RECEIVE_FAILING_LONG_MS; ms += rest.PULL_INTERVAL_MS)
      await advanceClock(rest.PULL_INTERVAL_MS);
    expect(memos.received).toBe(false);
    status = 200;
    await advanceClock(rest.PULL_INTERVAL_MS);
    flushSync();
    expect(memos.received).toBe(true);
    expect(seen).toEqual([false]);
  });

  it("送れずにいたものを送れたら、受け取る前に下ろす。送れ続けている間に送っても、下ろさない", async () => {
    const { syncStatus, nextPull, helpers } = await almostLong();
    await nextPull();
    await helpers.saveMemo(helpers.memo("a"));
    await idle();
    expect(syncStatus.pending).toBe(0);
    expect(syncStatus.receiveFailingLong).toBe(true);

    syncStatus.setFailing(true);
    syncStatus.setFailing(false);
    expect(syncStatus.receiveFailing).toBe(true);
    expect(syncStatus.receiveFailingLong).toBe(false);
  });

  it("送れたとの知らせより先に、送信待ちがなくなったと分かっても、下ろす", async () => {
    const { syncStatus, nextPull } = await almostLong();
    await nextPull();
    syncStatus.setFailing(true);
    expect(syncStatus.receiveFailingLong).toBe(true);
    await syncStatus.refresh();
    expect(syncStatus.receiveFailingLong).toBe(false);
  });

  it("書いた後等の、一定間隔でない受け取りに何度失敗しても、早く立てない", async () => {
    const { syncStatus, syncNow } = await almostLong();
    for (let i = 0; i < 3; i++) expect(await syncNow()).toBe("notReceived");
    expect(syncStatus.receiveFailingLong).toBe(false);
  });

  it("裏にあった間は数えない", async () => {
    const { syncStatus, RECEIVE_FAILING_LONG_MS } = await almostLong();
    browser.setVisibility("hidden");
    await advanceClock(RECEIVE_FAILING_LONG_MS);
    browser.setVisibility("visible");
    await idle();
    expect(syncStatus.receiveFailingLong).toBe(false);
  });

  it("オフラインになったら下ろし、その間は数えない", async () => {
    const { syncStatus, nextPull, RECEIVE_FAILING_LONG_MS } = await almostLong();
    await nextPull();
    expect(syncStatus.receiveFailingLong).toBe(true);
    browser.dispatch("offline");
    expect(syncStatus.receiveFailingLong).toBe(false);
    await advanceClock(RECEIVE_FAILING_LONG_MS);
    browser.dispatch("online");
    await idle();
    expect(syncStatus.receiveFailingLong).toBe(false);
  });

  it("何ページもの途中では下ろさず、終わりまで受け取れたら下ろす(隠れていた「同期できませんでした。」を、間に出さないように)", async () => {
    const { syncStatus, nextPull, syncNow } = await almostLong();
    await nextPull();
    expect(await syncNow()).toBe("notReceived");
    syncStatus.showResult("notReceived");
    const second = gate();
    let page = 0;
    server(async (url) => {
      if (!isPull(url)) return answers()(url);
      if (++page === 1) return changes({ memosSeq: 1, more: true });
      await second.opened;
      return changes({ memosSeq: 1 });
    });
    await nextPull();
    expect(syncStatus.receiveFailing).toBe(false);
    expect(syncStatus.receiveFailingLong).toBe(true);
    second.open();
    await idle();
    expect(syncStatus.receiveFailingLong).toBe(false);
    expect(syncStatus.result).toBe(null);
  });
});

describe("2つのウィンドウを並べて開いているとき(一定間隔で受け取るのは、先に開いたほうだけ)", () => {
  // どちらも受け取り終えたところまで進める。answer で、この後の受け取りの応え方を変える
  async function sideBySide() {
    silenceErrors();
    let status = 200;
    let page: Page = {};
    server((url) => (isPull(url) && status !== 200 ? status : answers(204, page)(url)));
    const first = await load();
    first.startSync();
    await idle();
    // 読み込み直した別のものを、2つ目のウィンドウにする(ブラウザの代わりとロックは、1つ目と分け合う)
    vi.resetModules();
    const second = {
      ...(await import("./sync")),
      ...(await import("./sync-status.svelte")),
    };
    second.startSync();
    await idle();
    const windows = [first, second];
    return {
      second,
      helpers: first.helpers,
      answer: (next: number, nextPage: Page = {}) => void ([status, page] = [next, nextPage]),
      nextPull: () => advanceClock(first.PULL_INTERVAL_MS),
      pullsUntilLong: first.RECEIVE_FAILING_LONG_MS / first.PULL_INTERVAL_MS,
      failingLong: () => windows.map(({ syncStatus }) => syncStatus.receiveFailingLong),
      saveFailed: () => windows.map(({ syncStatus }) => syncStatus.saveFailed),
    };
  }

  it("長く受け取れないと、どちらも受け取れていないとし、また受け取れたら、どちらもやめる", async () => {
    const { answer, nextPull, pullsUntilLong, failingLong } = await sideBySide();
    answer(500);
    const before = browser.otherTabs.postedTo(RECEIVE_RESULT_CHANNEL).length;
    // 1回目に失敗してから数える
    for (let i = 0; i < pullsUntilLong; i++) await nextPull();
    expect(failingLong()).toEqual([false, false]);
    await nextPull();
    expect(failingLong()).toEqual([true, true]);

    answer(200);
    await nextPull();
    expect(failingLong()).toEqual([false, false]);
    expect(browser.otherTabs.postedTo(RECEIVE_RESULT_CHANNEL).slice(before)).toEqual([
      ...Array<string>(pullsUntilLong + 1).fill("failed"),
      "received",
    ]);
  });

  it("続きのページが届き始めたら、受け取り終える前でも、どちらも数えるのをやめる", async () => {
    const { answer, nextPull, pullsUntilLong, failingLong } = await sideBySide();
    answer(500);
    // 1ページ目が届く回の次に、数え続けていれば長いとなるところまで進める
    for (let i = 1; i < pullsUntilLong; i++) await nextPull();
    const second = gate();
    let page = 0;
    server(async (url) => {
      if (!isPull(url)) return answers()(url);
      if (++page === 1) return changes({ memosSeq: 1, more: true });
      await second.opened;
      return changes({ memosSeq: 1 });
    });
    await nextPull();
    await nextPull();
    expect(page).toBe(2);
    expect(failingLong()).toEqual([false, false]);
    second.open();
    await idle();
  });

  describe("初めての受け取りに、どちらも失敗した後", () => {
    // 後に開いたほうの、初めての受け取りの様子(seen)を見張る。answer で、この後の受け取りの応え方を変える
    async function bothFailedFirst() {
      silenceErrors();
      let answer: (url: string) => number | Response | Promise<Response> = () => 500;
      server((url) => (isPull(url) ? answer(url) : answers()(url)));
      const first = await load();
      await first.memos.load();
      first.startSync();
      await idle();
      vi.resetModules();
      const { startSync } = await import("./sync");
      const { memos } = await import("../memos/memos.svelte");
      const { firstReceipt } = await import("./first-receipt.svelte");
      const { watch, flushSync } = await import("../../test/watch.svelte");
      await memos.load();
      startSync();
      await idle();
      const seen = watch(() => firstReceipt.state);
      return {
        seen,
        answerWith: (next: typeof answer) => void (answer = next),
        nextPull: async () => {
          await advanceClock(first.PULL_INTERVAL_MS);
          flushSync();
        },
      };
    }

    it("先に開いたほうが受け取り終えたら、後に開いたほうは、受け取っているとは一瞬も伝えずに終える", async () => {
      const { seen, answerWith, nextPull } = await bothFailedFirst();
      answerWith(() => changes({ memos: [remoteMemo("a")], memosSeq: 1 }));
      await nextPull();
      expect(seen).toEqual(["failing", null]);
    });

    it("先に開いたほうに続きのページが届き始めたら、後に開いたほうも、受け取っていると伝える", async () => {
      const { seen, answerWith, nextPull } = await bothFailedFirst();
      const last = gate();
      let page = 0;
      answerWith(async () => {
        if (++page > 1) await last.opened;
        return changes({ memosSeq: 1, more: page === 1 });
      });
      await nextPull();
      expect(seen).toEqual(["failing", "receiving"]);
      last.open();
      await idle();
    });
  });

  it("後に開いたほうが1度だけ失敗しても、先に開いたほうが受け取れたら、できなかった結果も消し、長く受け取れていないとはしない", async () => {
    const { second, answer, nextPull, pullsUntilLong, failingLong } = await sideBySide();
    answer(500);
    const outcome = await second.syncNow();
    expect(outcome).toBe("notReceived");
    second.syncStatus.showResult(outcome);

    answer(200);
    await nextPull();
    expect(second.syncStatus.result).toBe(null);
    expect(second.syncStatus.receiveFailing).toBe(false);
    for (let i = 0; i <= pullsUntilLong; i++) await nextPull();
    expect(failingLong()).toEqual([false, false]);
  });

  it("受け取った分を端末に保存できないと、どちらも保存できなかったとし、次に受け取れたら、どちらもやめる", async () => {
    const { helpers, answer, nextPull, saveFailed } = await sideBySide();
    answer(200, { memos: [remoteMemo("a")], memosSeq: 1 });
    const writable = helpers.failWrites();
    await nextPull();
    expect(saveFailed()).toEqual([true, true]);

    writable();
    await nextPull();
    expect(saveFailed()).toEqual([false, false]);
  });

  it("後に開いたほうが保存できなかったときも、どちらも保存できなかったとし、先に開いたほうが受け取れたら、どちらもやめる", async () => {
    const { second, helpers, answer, nextPull, saveFailed } = await sideBySide();
    answer(200, { memos: [remoteMemo("a")], memosSeq: 1 });
    const writable = helpers.failWrites();
    await second.syncNow();
    expect(saveFailed()).toEqual([true, true]);

    writable();
    await nextPull();
    expect(saveFailed()).toEqual([false, false]);
  });
});

describe("同期ボタン(syncNow)", () => {
  it("送信待ちを送ってから受け取り、できたとする。端末と画面に反映する", async () => {
    const { syncNow, memos, helpers } = await load();
    const sent = server(answers(204, { memos: [helpers.remoteMemo("x")], memosSeq: 7 }));
    await helpers.saveMemo(helpers.memo("a"));

    const done = syncNow();
    await idle();
    expect(await done).toBe("done");
    expect(sent.requests()[0]).toBe("PATCH /api/app/memos/a");
    expect(sent.requests().at(-1)).toSatisfy(isPull);
    expect(memos.list.map((memo) => memo.id)).toContain("x");
  });

  it("送れなかったら、受け取らず、送れなかったとする", async () => {
    const sent = server(answers(500));
    silenceErrors();
    const { syncNow, helpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));

    const done = syncNow();
    await idle();
    expect(await done).toBe("notSent");
    expect(pulls(sent.requests())).toEqual([]);
  });

  it("受け取れなかったら、受け取れなかったとする", async () => {
    server((url) => (isPull(url) ? 500 : 204));
    silenceErrors();
    const { syncNow } = await load();
    const done = syncNow();
    await idle();
    expect(await done).toBe("notReceived");
  });

  it("オフラインと分かっているときは、送信待ちがなければ、受け取れなかったとする", async () => {
    server(answers());
    const { syncNow } = await load({ onLine: false });
    const done = syncNow();
    await idle();
    expect(await done).toBe("notReceived");
  });

  it("送って 401 なら、送れなかったとし、サインインが要る状態にする", async () => {
    server(answers(401));
    const { syncNow, session, helpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));
    const done = syncNow();
    await idle();
    expect(await done).toBe("notSent");
    expect(session.signInRequired).toBe(true);
  });

  it("受け取りの最中に押したら、その終わりを待ち、もう一度受け取る(押す前に始まった受け取りでは足りないため)", async () => {
    const pulling = gate();
    const sent = server(async (url) => {
      if (isPull(url)) await pulling.opened;
      return answers()(url);
    });
    const { startSync, syncNow } = await load();
    startSync();
    await idle();
    expect(pulls(sent.requests())).toHaveLength(1);

    let result: unknown;
    void syncNow().then((outcome) => (result = outcome));
    await idle();
    expect(pulls(sent.requests())).toHaveLength(1);
    expect(result).toBeUndefined();

    pulling.open();
    await idle();
    expect(pulls(sent.requests())).toHaveLength(2);
    expect(result).toBe("done");
  });

  it("途中のページが失敗する間に押しても、もう一度受け取る(届いた分を画面に出している間も、受け取りの最中とするため)", async () => {
    silenceErrors();
    const { syncNow, startSync, memos, helpers } = await load();
    const many = Array.from({ length: 300 }, (_, i) => helpers.remoteMemo(`m${i}`));
    const second = gate();
    let cut = true;
    server(async (url) => {
      if (!isPull(url)) return answers()(url);
      if (url.endsWith("memosSince=0")) return changes({ memos: many, memosSeq: 300, more: true });
      await second.opened;
      if (cut) {
        cut = false;
        throw new TypeError("切れた");
      }
      return changes({ memos: [helpers.remoteMemo("last")], memosSeq: 301 });
    });
    startSync();
    await idle();

    const done = syncNow();
    second.open();
    expect(await done).toBe("done");
    expect(memos.list).toHaveLength(301);
  });

  it("受け取った分を端末から読めなくても、サインインが要ることを伝える", async () => {
    silenceErrors();
    const { syncNow, session, helpers } = await load();
    server((url) => {
      if (!isPull(url)) return answers()(url);
      if (!url.endsWith("memosSince=0")) {
        // 次に端末を読むのは、届いた分を画面に出すとき
        vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementationOnce(() => {
          throw new Error("読めない");
        });
        return 401;
      }
      return changes({ memos: [helpers.remoteMemo("a")], memosSeq: 1, more: true });
    });
    expect(await syncNow()).toBe("notReceived");
    expect(session.signInRequired).toBe(true);
  });

  it("たくさんのメモの最後のページの間に押しても、もう一度受け取る(端末から読み直して画面に出している間も、受け取りの最中とするため)", async () => {
    const { syncNow, startSync, helpers } = await load();
    const many = Array.from({ length: 300 }, (_, i) => helpers.remoteMemo(`m${i}`));
    const last = gate();
    const sent = server(async (url) => {
      if (!isPull(url)) return answers()(url);
      if (url.endsWith("memosSince=0")) return changes({ memos: many, memosSeq: 300, more: true });
      await last.opened;
      return changes({ memosSeq: 300 });
    });
    startSync();
    await idle();

    const done = syncNow();
    last.open();
    expect(await done).toBe("done");
    expect(pulls(sent.requests())).toEqual([pull(0), pull(300), pull(300)]);
  });
});

describe("画面が古いとき(409)", () => {
  it("送って 409 なら、古い状態にして止める(送信待ちは残し、送り直さず、送れていないとも出さない)", async () => {
    const sent = server(answers(409));
    const { startSync, syncStatus, getOutbox, helpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));
    startSync();
    await idle();

    expect(syncStatus.outdated).toBe(true);
    expect(syncStatus.heldBy).toBe(null);
    await advanceClock(10 * MINUTE_MS);
    expect(sent.requests()).toEqual(["PATCH /api/app/memos/a"]);
    expect(await getOutbox()).toHaveLength(1);
  });

  it("受け取って 409 なら、古い状態にして、もう受け取らない", async () => {
    const sent = server((url) => (isPull(url) ? 409 : answers()(url)));
    const { startSync, syncStatus } = await load();
    startSync();
    await idle();
    expect(syncStatus.outdated).toBe(true);

    const before = sent.requests().length;
    await advanceClock(10 * MINUTE_MS);
    expect(sent.requests()).toHaveLength(before);
  });

  it("古くなったら、表にあっても一定間隔の受け取りを手放し、古い間は受け持ち直さない(ほかの表のタブが代われるように)", async () => {
    server((url) => (isPull(url) ? 409 : answers()(url)));
    const { startSync, syncStatus } = await load();
    startSync();
    await idle();
    expect(syncStatus.outdated).toBe(true);
    expect(await pollLockFree()).toBe(true);

    browser.setVisibility("hidden");
    browser.setVisibility("visible");
    await idle();
    expect(await pollLockFree()).toBe(true);
  });

  it("古い間は、積んでも送らない(送っても 409 になるだけのため)", async () => {
    const sent = server((url) => (isPull(url) ? 409 : answers()(url)));
    const { startSync, syncStatus, helpers } = await load();
    startSync();
    await idle();
    expect(syncStatus.outdated).toBe(true);

    await helpers.saveMemo(helpers.memo("a"));
    await advanceClock(MINUTE_MS);
    expect(sends(sent.requests())).toEqual([]);
  });
});

describe("サインインが要るとき(401)", () => {
  it("送って 401 なら、サインインが要る状態にして止める(送り直さず、送れていないとも出さない)", async () => {
    const sent = server(answers(401));
    const { startSync, session, syncStatus, helpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));
    startSync();
    await idle();

    expect(session.signInRequired).toBe(true);
    expect(syncStatus.heldBy).toBe(null);
    await advanceClock(10 * MINUTE_MS);
    expect(sent.requests()).toEqual(["PATCH /api/app/memos/a"]);
  });

  it("受け取って 401 なら、サインインが要る状態にする", async () => {
    server((url) => (isPull(url) ? 401 : answers()(url)));
    const { startSync, session } = await load();
    startSync();
    await idle();
    expect(session.signInRequired).toBe(true);
  });

  it("サインインが要る間は、積んでも送りも受け取りもしない", async () => {
    const sent = server(answers());
    const { startSync, helpers } = await load({ signedIn: false });
    startSync();
    await helpers.saveMemo(helpers.memo("a"));
    await advanceClock(MINUTE_MS);
    expect(sent.requests()).toEqual([]);
  });

  it("サインインし直したら(resumeSync)、送ってから受け取る", async () => {
    const sent = server(answers());
    const { startSync, resumeSync, session, helpers } = await load({ signedIn: false });
    startSync();
    await helpers.saveMemo(helpers.memo("a"));
    await idle();

    expect(await session.signIn("パスフレーズ")).toEqual({ kind: "ok" });
    resumeSync();
    await idle();
    expect(sent.requests()).toEqual([
      "POST /api/app/auth/sign-in",
      "PATCH /api/app/memos/a",
      pull(0),
    ]);
  });

  it("401 の後にほかのタブでサインインし直したら、送ってから受け取る", async () => {
    let status = 401;
    const sent = server(answers(() => status));
    const { startSync, session, helpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));
    startSync();
    await idle();
    expect(session.signInRequired).toBe(true);

    status = 204;
    const before = sent.requests().length;
    browser.storageChanged(SIGNED_IN_KEY, { oldValue: EXPIRED, newValue: SIGNED_IN });
    await idle();
    expect(sent.requests().slice(before)).toEqual(["PATCH /api/app/memos/a", pull(0)]);
  });
});

describe("止めている間(pauseSync。サインアウトの間)", () => {
  it("止めると、積んでも・送り直しの時刻が来ても、送りも受け取りもしない", async () => {
    const sent = server(answers(500));
    silenceErrors();
    const { startSync, pauseSync, helpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));
    startSync();
    await idle();
    expect(sends(sent.requests())).toHaveLength(1);

    await pauseSync();
    await helpers.saveMemo(helpers.memo("b"));
    browser.dispatch("focus");
    await advanceClock(10 * MINUTE_MS);
    expect(sent.requests()).toEqual(["PATCH /api/app/memos/a"]);
  });

  it.each([
    ["送っている最中", (url: string) => !isPull(url)],
    ["受け取りの最中", isPull],
  ])("%sなら、終わるまで待つ", async (_, held) => {
    const response = gate();
    server(async (url) => {
      if (held(url)) await response.opened;
      return answers()(url);
    });
    const { startSync, pauseSync, helpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));
    startSync();
    await idle();

    let paused = false;
    void pauseSync().then(() => (paused = true));
    await idle();
    expect(paused).toBe(false);
    response.open();
    await idle();
    expect(paused).toBe(true);
  });

  // 待つと、ほかが何枚もの画像を送り終えるまで、サインアウトが終わらない
  describe("ほかのタブ・Service Worker が送るロックの順番を待っていても、先に取られるのを待たない", () => {
    const patches = (requests: string[], id: string) =>
      requests.filter((request) => request === `PATCH /api/app/memos/${id}`);

    it.each([
      [
        "受け取りの最中(続きのページがあり、送るのも順番を待っている)",
        isPull,
        [],
        // 受け取った1ページは、止めたときに出す
        ["x"],
      ],
      [
        "送っている最中(その間に積まれ、受け取りも待っている)",
        (url: string) => url.endsWith("/a"),
        ["a"],
        [],
      ],
    ])("%s", async (_, held, stored, shown) => {
      const response = gate();
      const { startSync, pauseSync, memos, helpers } = await load();
      const sent = server(async (url) => {
        if (held(url)) await response.opened;
        return answers(204, { memos: [helpers.remoteMemo("x")], memosSeq: 1, more: true })(url);
      });
      for (const id of stored) await helpers.saveMemo(helpers.memo(id));
      startSync();
      await idle();
      const other = gate();
      const otherHeld = navigator.locks.request("meep-send", () => other.opened);
      browser.dispatch("focus");
      await helpers.saveMemo(helpers.memo("b"));
      await idle();

      const paused = pauseSync();
      response.open();
      await paused;
      expect(memos.list.map(({ id }) => id)).toEqual(shown);
      other.open();
      await otherHeld;
      await idle();
      expect(patches(sent.requests(), "b")).toEqual([]);
      expect(pulls(sent.requests()).length).toBeLessThanOrEqual(1);
    });
  });

  it("ほかのタブを待っている間に止め、何も送らなかったら、送れない知らせを消さない", async () => {
    silenceErrors();
    server(answers(500));
    const { startSync, pauseSync, syncStatus, helpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));
    startSync();
    await idle();
    expect(syncStatus.heldBy).toBe("failing");
    const other = gate();
    const held = navigator.locks.request("meep-send", () => other.opened);
    await helpers.saveMemo(helpers.memo("b"));
    await idle();
    await pauseSync();
    other.open();
    await held;
    await idle();
    expect(syncStatus.heldBy).toBe("failing");
  });

  it("画像を送る前に止めたら、前に画像を送れなかった知らせを消さない(その画像を、送り直していないため)", async () => {
    silenceErrors();
    const response = gate();
    server(async (url) => {
      if (url.endsWith("/b")) await response.opened;
      return url.includes("/images/") ? 500 : answers()(url);
    });
    const { startSync, pauseSync, syncStatus, helpers, imageHelpers } = await load();
    await imageHelpers.saveImage("i");
    startSync();
    await idle();
    expect(syncStatus.heldBy).toBe("failing");
    await helpers.saveMemo(helpers.memo("b"));
    await idle();
    const paused = pauseSync();
    response.open();
    await paused;
    await idle();
    expect(syncStatus.heldBy).toBe("failing");
  });

  it("受け取りの後始末の間に送り始めていたら、後始末が先に終わっても、送り終えるまで待つ", async () => {
    const [removal, response] = [gate(), gate()];
    server(async (url) => {
      if (!isPull(url)) await response.opened;
      return answers()(url);
    });
    const { startSync, pauseSync, memos, helpers } = await load();
    vi.spyOn(memos, "finishRemoval").mockReturnValueOnce(removal.opened);
    startSync();
    await idle();
    await helpers.saveMemo(helpers.memo("a"));
    await idle();
    let paused = false;
    void pauseSync().then(() => (paused = true));
    removal.open();
    await idle();
    expect(paused).toBe(false);
    response.open();
    await idle();
    expect(paused).toBe(true);
  });

  it("止めている間は一定間隔の受け取りを手放し、再開(resumeSync)すると、表にあれば受け持ち直す", async () => {
    const sent = server(answers());
    const { startSync, pauseSync, resumeSync, PULL_INTERVAL_MS } = await load();
    startSync();
    await idle();
    await pauseSync();
    expect(await pollLockFree()).toBe(true);

    resumeSync();
    await idle();
    expect(await pollLockFree()).toBe(false);
    const before = pulls(sent.requests()).length;
    await advanceClock(PULL_INTERVAL_MS);
    expect(pulls(sent.requests())).toHaveLength(before + 1);
  });

  it("裏にある間に再開(resumeSync)しても、一定間隔の受け取りは受け持たない(表のタブに任せる)", async () => {
    server(answers());
    const { startSync, pauseSync, resumeSync } = await load();
    startSync();
    await idle();
    await pauseSync();
    browser.setVisibility("hidden");

    resumeSync();
    await idle();
    expect(await pollLockFree()).toBe(true);
  });

  it("再開(resumeSync)すると、送ってから受け取る", async () => {
    const sent = server(answers());
    const { startSync, pauseSync, resumeSync, helpers } = await load();
    startSync();
    await idle();
    await pauseSync();
    await helpers.saveMemo(helpers.memo("a"));
    await idle();
    const before = sent.requests().length;

    resumeSync();
    await idle();
    expect(sent.requests().slice(before)).toEqual(["PATCH /api/app/memos/a", pull(0)]);
  });
});

describe("端末への保存の失敗", () => {
  // 開いたときの受け取りが終わってから返す(その書き込みを失敗させないように)
  async function started() {
    server(answers());
    silenceErrors();
    const loaded = await load();
    loaded.startSync();
    await idle();
    return loaded;
  }

  it("書けなかったメモがある間は、ほかのメモ・カテゴリを保存できても知らせを残し、そのメモを書き直せたら消す", async () => {
    const { syncStatus, memos, categories, helpers } = await started();
    const { RETRY_DELAY_MS } = await import("../storage/retry-write");

    const restore = helpers.failWrites();
    memos.add("a");
    await idle();
    expect(syncStatus.saveFailed).toBe(true);

    restore();
    memos.add("b");
    categories.add("c");
    await idle();
    expect(syncStatus.saveFailed).toBe(true);

    await advanceClock(RETRY_DELAY_MS);
    expect(syncStatus.saveFailed).toBe(false);
  });

  it("書けなかったカテゴリも、書き直せるまで知らせを残す", async () => {
    const { syncStatus, memos, categories, helpers } = await started();
    const { RETRY_DELAY_MS } = await import("../storage/retry-write");

    helpers.failNextWrite();
    categories.add("c");
    await idle();
    memos.add("b");
    await idle();
    expect(syncStatus.saveFailed).toBe(true);

    await advanceClock(RETRY_DELAY_MS);
    expect(syncStatus.saveFailed).toBe(false);
  });

  it("書けなかった画像の知らせは、次に何かを保存できたら消す(画像は書き直さず、付けた欄が、付かなかった画像を知らせるため)", async () => {
    const { syncStatus, memos, putImage, helpers } = await started();
    const { images } = await import("#shared/test/images");

    helpers.failNextWrite();
    await putImage("x", images("x"));
    expect(syncStatus.saveFailed).toBe(true);

    memos.add("b");
    await idle();
    expect(syncStatus.saveFailed).toBe(false);
  });

  it("受け取った分を保存できなかったら知らせを出し、書いて保存できても消さず、次に受け取れたら消す", async () => {
    server(answers(204, { memosSeq: 3 }));
    silenceErrors();
    const { startSync, syncStatus, getSeq, helpers, PULL_INTERVAL_MS } = await load();
    const restore = helpers.failWrites();
    startSync();
    await idle();
    expect(syncStatus.saveFailed).toBe(true);
    restore();

    await helpers.saveMemo(helpers.memo("a"));
    expect(syncStatus.saveFailed).toBe(true);

    await advanceClock(PULL_INTERVAL_MS);
    expect(await getSeq("memos")).toBe(3);
    expect(syncStatus.saveFailed).toBe(false);
  });

  it("カテゴリは書けて、メモの受け取った分を書けなかったときも、知らせを出す", async () => {
    server(answers(204, { categoriesSeq: 2, memosSeq: 3 }));
    silenceErrors();
    const { startSync, syncStatus, getSeq, helpers } = await load();
    helpers.failMemoWrites();
    startSync();
    await idle();
    expect(await getSeq("categories")).toBe(2);
    expect(await getSeq("memos")).toBe(0);
    expect(syncStatus.saveFailed).toBe(true);
  });

  it.each([
    ["サーバが失敗した", () => 500],
    ["サーバが応えない", () => new Promise<never>(() => {})],
    [
      "つながらない",
      () => {
        throw new TypeError("Failed to fetch");
      },
    ],
  ])("受け取れなくても、%sときは保存の失敗の知らせを出さない", async (_, answer) => {
    server((url) => (isPull(url) ? answer() : answers()(url)));
    silenceErrors();
    const { startSync, syncStatus } = await load();
    startSync();
    await idle();
    await advanceClock(API_TIMEOUT_MS);
    expect(syncStatus.saveFailed).toBe(false);
  });
});

describe("開いている間に、ブラウザがデータベースを消したとき(サイトのデータを消した等)", () => {
  // 番号0からの受け取りには page を、その後は変更がないと応えるサーバから、受け取り終えたタブ。
  // clear で消す。clearDuringPull は、次の受け取りの間に1度だけ消す
  async function received(page: Page) {
    const loaded = await load();
    const clear = async () => {
      await loseConnection(() => loaded.getSeq("memos"));
      await deleteDB(loaded.DB_NAME);
    };
    let clears = false;
    server(async (url) => {
      if (!isPull(url)) return 204;
      if (clears) {
        clears = false;
        await clear();
      }
      const { memosSeq, categoriesSeq } = page;
      return changes(pull(0) === `GET ${url}` ? page : { memosSeq, categoriesSeq });
    });
    await loaded.syncNow();
    return { ...loaded, clear, clearDuringPull: () => (clears = true) };
  }

  // 片方だけを受け取ったことがあるとき(もう片方の番号は0のまま)も、それぞれの番号で分かる
  it("メモを受け取っている間でも、初めから受け取り直す", async () => {
    const { syncNow, clearDuringPull, getMemo } = await received({
      memos: [remoteMemo("a")],
      memosSeq: 2,
    });
    clearDuringPull();
    expect(await syncNow()).toBe("done");
    expect(await getMemo("a")).toEqual(memo("a"));
  });

  it("カテゴリを受け取っている間でも、初めから受け取り直す", async () => {
    const { syncNow, clearDuringPull, getCategory } = await received({
      categories: [remoteCategory("c")],
      categoriesSeq: 1,
    });
    clearDuringPull();
    expect(await syncNow()).toBe("done");
    expect(await getCategory("c")).toEqual(category("c"));
  });

  it("受け取り直す前に直した、前からあるメモも、画面に残し、受け取り直した後に保存する", async () => {
    silenceErrors();
    const { syncNow, clear, memos, getMemo, SAVE_DELAY_MS } = await received({
      memos: [remoteMemo("a")],
      memosSeq: 2,
    });
    const { RETRY_DELAY_MS } = await import("../storage/retry-write");
    await clear();
    memos.updateBody("a", "直した");
    await advanceClock(SAVE_DELAY_MS);
    await idle();
    expect(memos.list.map(({ body }) => body)).toEqual(["直した"]);

    await syncNow();
    await advanceClock(RETRY_DELAY_MS);
    await idle();
    expect(memos.list.map(({ body }) => body)).toEqual(["直した"]);
    expect((await getMemo("a"))?.body).toBe("直した");
  });

  // もう片方(カテゴリ・メモ)だけを受け取り終えていても、同じ
  it("受け取り直す前にほかのタブの知らせを読んでも、端末にないメモを、消えたものとしない。受け取り直した後も出ている", async () => {
    const { syncNow, clear, memos, applyRemoteCategories } = await received({
      memos: [remoteMemo("a")],
      memosSeq: 2,
    });
    await clear();
    await applyRemoteCategories([], 0);
    browser.otherTabs.send({ saved: ["a"], deleted: [] }, "meep-memos");
    await idle();
    expect(memos.list).toEqual([memo("a")]);

    await syncNow();
    expect(memos.list).toEqual([memo("a")]);
  });

  it("カテゴリも、受け取り直す前にほかのタブの知らせを読んで、消えたものとしない", async () => {
    const { syncNow, clear, categories, applyRemoteMemos } = await received({
      categories: [remoteCategory("c")],
      categoriesSeq: 1,
    });
    await clear();
    await applyRemoteMemos([], 0);
    browser.otherTabs.send({ saved: ["c"], deleted: [] }, "meep-categories");
    await idle();
    expect(categories.list).toEqual([category("c")]);

    await syncNow();
    expect(categories.list).toEqual([category("c")]);
  });
});

describe("ほかのタブのサインアウトがデータベースを消したとき", () => {
  // このタブは譲って接続を閉じ、譲ったことは知らせない(shared/db/connection.ts)
  it("受け取りの途中で消されて、受け取った分を書けなくても、保存の失敗の知らせを出さない", async () => {
    const { DB_NAME } = await import("#shared/db");
    server(async (url) => {
      if (isPull(url)) await deleteDB(DB_NAME);
      return answers(204, { memosSeq: 3 })(url);
    });
    silenceErrors();
    const { startSync, syncStatus, isClosed } = await load();
    startSync();
    await idle();
    expect(isClosed()).toBe(true);
    expect(syncStatus.saveFailed).toBe(false);
  });

  it("消された後に書いたメモを書けなくても、書き直さず、保存の失敗の知らせを出さない", async () => {
    server(answers());
    silenceErrors();
    const { startSync, syncStatus, memos, DB_NAME } = await load();
    const { RETRY_DELAY_MS } = await import("../storage/retry-write");
    startSync();
    await idle();
    await deleteDB(DB_NAME);

    memos.add("a");
    await idle();
    await advanceClock(RETRY_DELAY_MS * 3);
    expect(syncStatus.saveFailed).toBe(false);
  });
});

describe("新しい版に端末の保存を譲ったとき", () => {
  it("画面が古いことにする(その後に打った内容が、黙って消えないように)", async () => {
    server(answers());
    const { startSync, syncStatus, DB_NAME } = await load();
    startSync();
    await idle();
    expect(syncStatus.outdated).toBe(false);

    await openNewerVersion(DB_NAME);
    expect(syncStatus.outdated).toBe(true);
  });

  it("書けていないものがあれば、書き直しをやめた後も、書けていないままと伝える", async () => {
    server(answers());
    silenceErrors();
    const { startSync, syncStatus, memos, DB_NAME } = await load();
    const { RETRY_DELAY_MS } = await import("../storage/retry-write");
    const { failWrites } = await import("#shared/test/memos");
    startSync();
    await idle();
    failWrites();
    memos.add("a");
    await idle();
    expect(syncStatus.writesFailing).toBe(true);

    await openNewerVersion(DB_NAME);
    await advanceClock(RETRY_DELAY_MS);
    expect(syncStatus.writesFailing).toBe(true);
  });

  it("受け取った分を書いている間に譲ったのなら、保存できなかったとはせず、ほかのタブにも知らせない", async () => {
    silenceErrors();
    server(answers(204, { memos: [remoteMemo("a")], memosSeq: 1 }));
    const { syncNow, syncStatus, isClosed, DB_NAME } = await load();
    const { put } = IDBObjectStore.prototype;
    let yielding: Promise<void> | undefined;
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (
      this: IDBObjectStore,
      ...args
    ) {
      yielding ??= openNewerVersion(DB_NAME);
      const request = Reflect.apply(put, this, args);
      // 接続を閉じるまで、読み続けて書き込みを終わらせず、閉じたら取り消す
      const abortOnceClosed = () => {
        if (isClosed()) this.transaction.abort();
        else this.count().addEventListener("success", abortOnceClosed);
      };
      request.addEventListener("success", abortOnceClosed);
      return request;
    });
    await syncNow();
    await yielding;
    expect(isClosed()).toBe(true);
    expect(syncStatus.saveFailed).toBe(false);
    expect(browser.otherTabs.postedTo(RECEIVE_RESULT_CHANNEL)).toEqual([]);
  });

  it("一定間隔の受け取りを手放す(ほかの表のタブが代われるように)", async () => {
    server(answers());
    const { startSync, DB_NAME } = await load();
    startSync();
    await idle();
    expect(await pollLockFree()).toBe(false);

    await openNewerVersion(DB_NAME);
    expect(await pollLockFree()).toBe(true);
  });

  it("開く前に新しい版になっていても、同期を始めたら、画面が古いことにする(古い画面を読み込み直したとき)", async () => {
    server(answers());
    silenceErrors();
    const { DB_NAME } = await import("#shared/db");
    await openNewerVersion(DB_NAME);
    vi.resetModules();
    const { startSync, syncStatus, getSeq } = await load();
    await getSeq("memos").catch(() => {});

    startSync();
    expect(syncStatus.outdated).toBe(true);
  });
});

describe("同期の状態", () => {
  it("送れなかったら「送れていない」を立て、送れたら下ろす", async () => {
    let status = 500;
    server(answers(() => status));
    silenceErrors();
    const { startSync, syncStatus, helpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));
    startSync();
    await idle();
    expect(syncStatus.heldBy).toBe("failing");

    status = 204;
    await advanceClock(5 * SECOND_MS);
    expect(syncStatus.heldBy).toBe(null);
  });

  it.each([
    ["送れたら", 204, false],
    ["送れなかったら", 500, true],
  ])("このタブが送って%s、そのことをほかのタブに知らせる", async (_, status, failed) => {
    server(answers(status));
    silenceErrors();
    const { startSync, helpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));
    startSync();
    await idle();
    expect(browser.otherTabs.postedTo(RESULT_CHANNEL)).toEqual([failed]);
  });

  describe("ほかのタブ・Service Worker が送ったとき", () => {
    // ほかのタブで書く・送り終える。読み込み直した別のものを使うため、このタブの送る処理には知らされない
    async function otherTab() {
      vi.resetModules();
      return import("#shared/test/memos");
    }
    // ほかのタブ・Service Worker が、送った結果を知らせる
    const announce = (failed: boolean) => browser.otherTabs.send(failed, RESULT_CHANNEL);

    // 送信待ちなしで始めてから、ほかのタブがメモを書いて送るのに失敗した
    async function afterFailureElsewhere(options?: BrowserOptions) {
      let answer: () => number | Promise<number> = () => 500;
      const sent = server((url) => (isPull(url) ? answers()(url) : answer()));
      silenceErrors();
      const { startSync, syncStatus } = await load(options);
      startSync();
      await idle();
      const { memo, saveMemo, saveMemoSent } = await otherTab();
      await saveMemo(memo("a"));
      announce(true);
      await idle();
      return {
        syncStatus,
        sent,
        // この後に送ったものへの応え方を替える
        answerWith: (next: typeof answer) => (answer = next),
        // ほかのタブが送り終えた(知らせるのは announce)
        sendElsewhere: () => saveMemoSent(memo("a")),
        writeElsewhere: (id: string) => saveMemo(memo(id)),
      };
    }

    it("送れなかったら、数え直し、送れていないとする", async () => {
      const { syncStatus } = await afterFailureElsewhere();
      expect(syncStatus.pending).toBe(1);
      expect(syncStatus.isWaiting("a")).toBe(true);
    });

    it("送れたら、数え直し、送れていないのをやめる", async () => {
      const { syncStatus, sendElsewhere, writeElsewhere } = await afterFailureElsewhere();
      await sendElsewhere();
      announce(false);
      await idle();
      expect(syncStatus.pending).toBe(0);

      // 送れていないままなら、次に積んだものに、送る前から印が付く
      await writeElsewhere("b");
      await syncStatus.refresh();
      expect(syncStatus.isWaiting("b")).toBe(false);
    });

    it("送れなかったら、このタブでも送り直す(送ったタブが閉じても、送られるように)", async () => {
      const { syncStatus, sent, answerWith } = await afterFailureElsewhere();
      expect(sends(sent.requests())).toEqual([]);
      answerWith(() => 204);
      await advanceClock(5 * SECOND_MS);
      expect(sends(sent.requests())).toEqual(["PATCH /api/app/memos/a"]);
      expect(syncStatus.pending).toBe(0);
    });

    it("送れたら、このタブでは送り直さない", async () => {
      const sent = server(answers());
      const { startSync } = await load();
      startSync();
      await idle();
      announce(false);
      // このタブが送れば、ほかのタブが積んだものも一緒に送られる
      const { memo, saveMemo } = await otherTab();
      await saveMemo(memo("a"));
      await advanceClock(5 * SECOND_MS);
      expect(sends(sent.requests())).toEqual([]);
    });

    it("裏にある間は、このタブでは送り直さない(表に戻ったときに送る)", async () => {
      const { sent } = await afterFailureElsewhere({ visible: false });
      await advanceClock(MINUTE_MS);
      expect(sends(sent.requests())).toEqual([]);
    });

    it("続けて送れなくても、このタブの送り直しの予約は、延ばしも増やしもしない", async () => {
      const { sent } = await afterFailureElsewhere();
      await advanceClock(4 * SECOND_MS);
      announce(true);
      await advanceClock(SECOND_MS);
      expect(sends(sent.requests())).toHaveLength(1);
      await advanceClock(4 * SECOND_MS);
      expect(sends(sent.requests())).toHaveLength(1);
    });

    it("送れたら、予約していた送り直しをやめ、次に送れなかったときの間隔を初めに戻す", async () => {
      const { sent } = await afterFailureElsewhere();
      await advanceClock(5 * SECOND_MS);
      expect(sends(sent.requests())).toHaveLength(1);
      // このタブでも失敗し、次は10秒後になっている。メモは残したまま、送れたとだけ知らせる(予約が残っていれば送るため)
      announce(false);
      await advanceClock(10 * SECOND_MS);
      expect(sends(sent.requests())).toHaveLength(1);
      announce(true);
      await advanceClock(5 * SECOND_MS);
      expect(sends(sent.requests())).toHaveLength(2);
    });

    it("このタブが送っている間に送れなかったと知らされても、このタブが送れたら、送り直さない", async () => {
      const { sent, answerWith, writeElsewhere } = await afterFailureElsewhere();
      const sending = gate();
      answerWith(() => sending.opened.then(() => 204));
      browser.dispatch("online");
      await idle();
      announce(true);
      sending.open();
      await idle();
      expect(sends(sent.requests())).toHaveLength(1);
      // 予約が残っていれば、ほかのタブが積んだものを送る
      await writeElsewhere("b");
      await advanceClock(5 * SECOND_MS);
      expect(sends(sent.requests())).toHaveLength(1);
    });

    it("このタブが送っている間に送り直しの時刻が来ても、その後に失敗したら、また送り直す", async () => {
      const { sent, answerWith } = await afterFailureElsewhere();
      const sending = gate();
      answerWith(() => sending.opened.then(() => 500));
      browser.dispatch("online");
      await idle();
      announce(true);
      await advanceClock(5 * SECOND_MS);
      sending.open();
      await idle();
      expect(sends(sent.requests())).toHaveLength(1);

      await advanceClock(5 * SECOND_MS);
      expect(sends(sent.requests())).toHaveLength(2);
    });
  });

  it("送信待ちの件数を、開いたとき・積んだとき・送り終えたときに数え直す", async () => {
    let status = 500;
    server(answers(() => status));
    silenceErrors();
    const { startSync, syncStatus, helpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));

    // 開いたとき(送るのに失敗し、残る)
    startSync();
    await idle();
    expect(syncStatus.pending).toBe(1);

    // 積んだとき
    await helpers.saveMemo(helpers.memo("b"));
    await idle();
    expect(syncStatus.pending).toBe(2);

    // 送り終えたとき
    status = 204;
    await advanceClock(5 * MINUTE_MS);
    expect(syncStatus.pending).toBe(0);
  });

  it("画像を送っている間も、先に送り終えたメモは、送れるのを待っていないことにする(画像は何分もかかることがあるため)", async () => {
    let failing = true;
    const uploads = { i: gate(), j: gate() };
    server(async (url) => {
      if (!url.includes("/images/")) return answers()(url);
      if (failing) return 500;
      await uploads[url.includes("/i/") ? "i" : "j"].opened;
      return 204;
    });
    silenceErrors();
    const { startSync, syncStatus, helpers, imageHelpers } = await load();
    const { memo, memoImage } = await import("#shared/test/memo");
    // 失敗した画像の次から送るため、先に k を失敗させて、i・j の順にする
    await imageHelpers.saveImage("k");
    startSync();
    await idle();
    expect(syncStatus.heldBy).toBe("failing");
    await imageHelpers.saveImage("i");
    await idle();
    await imageHelpers.saveImage("j");
    await idle();
    await helpers.saveMemo(memo("a"));
    await helpers.saveMemo(memo("b", "b", { images: [memoImage("i")] }));
    await idle();
    failing = false;
    browser.dispatch("online");
    await idle();
    expect(["a", "b"].map(syncStatus.isWaiting)).toEqual([false, true]);

    uploads.i.open();
    await idle();
    expect(syncStatus.imagesPending).toBe(true);
    expect(syncStatus.isWaiting("b")).toBe(false);
    uploads.j.open();
    await idle();
    expect(syncStatus.imagesPending).toBe(false);
  });

  it("送れない画像がある間に、文字だけのメモを書いても、すぐ送れるなら、送れていない印を一度も付けない(書くたびにちらつかないように)", async () => {
    const sending = gate();
    server(async (url) => {
      if (url.includes("/images/")) return 500;
      if (url.endsWith("/a")) await sending.opened;
      return answers()(url);
    });
    silenceErrors();
    const { startSync, syncStatus, helpers, imageHelpers, COUNT_DELAY_MS } = await load();
    await imageHelpers.saveImage("i");
    startSync();
    await idle();
    expect(syncStatus.heldBy).toBe("failing");

    await helpers.saveMemo(helpers.memo("a"));
    await idle();
    await advanceClock(COUNT_DELAY_MS - 1);
    expect(syncStatus.isWaiting("a")).toBe(false);
    // 送っている最中に書いたものは、すぐには送れないため、すぐ付ける
    await helpers.saveMemo(helpers.memo("b"));
    await idle();
    expect(syncStatus.isWaiting("b")).toBe(true);
    sending.open();
    await idle();
    expect([syncStatus.isWaiting("a"), syncStatus.isWaiting("b")]).toEqual([false, false]);
  });

  it("送り始めても、少しの間に送れなければ、送れていない印を付ける(ほかのタブが送っている最中・応えないとき)", async () => {
    server((url) => (url.includes("/images/") ? 500 : answers()(url)));
    silenceErrors();
    const { startSync, syncStatus, helpers, imageHelpers, COUNT_DELAY_MS } = await load();
    const { withSendLock } = await import("#shared/send");
    await imageHelpers.saveImage("i");
    startSync();
    await idle();
    const otherTab = gate();
    const held = withSendLock(() => otherTab.opened);

    await helpers.saveMemo(helpers.memo("a"));
    await idle();
    await advanceClock(COUNT_DELAY_MS);
    expect(syncStatus.isWaiting("a")).toBe(true);
    otherTab.open();
    await held;
    await idle();
    expect(syncStatus.isWaiting("a")).toBe(false);
  });

  it("送れない間(サインインが要る)に書いたメモも、数え直す", async () => {
    server(answers(401));
    const { startSync, syncStatus, helpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));
    startSync();
    await idle();
    await helpers.saveMemo(helpers.memo("b"));
    await idle();
    expect(syncStatus.pending).toBe(2);
  });

  it("画面に戻ったときも数え直す(裏にある間にほかで送り、知らせが来なかった分)", async () => {
    server(answers());
    // サインインが要る間は送らないため、数え直すのは画面に戻ったときだけになる
    const { startSync, syncStatus, getOutbox, removeOutboxEntry, helpers } = await load({
      signedIn: false,
    });
    startSync();
    await helpers.saveMemo(helpers.memo("a"));
    await idle();
    expect(syncStatus.pending).toBe(1);

    browser.setVisibility("hidden");
    // ほかで送り、送信待ちから消した
    const [entry] = await getOutbox();
    await removeOutboxEntry(entry);
    browser.setVisibility("visible");
    await idle();
    expect(syncStatus.pending).toBe(0);
  });
});

describe("画面を閉じた後に任せる", () => {
  function serviceWorker(register: (tag: string) => Promise<void>) {
    return { ready: Promise.resolve({ sync: { register } }) };
  }

  it("画面が裏に回ったら、ブラウザに送るよう頼む", async () => {
    server(answers());
    const register = vi.fn(async () => {});
    const { startSync, SYNC_TAG } = await load({ serviceWorker: serviceWorker(register) });
    startSync();
    await idle();
    expect(register).not.toHaveBeenCalled();

    browser.setVisibility("hidden");
    await idle();
    expect(register).toHaveBeenCalledWith(SYNC_TAG);
  });

  it.each([
    ["オフラインで開いたら", false, () => {}],
    ["オフラインになったら", true, () => browser.dispatch("offline")],
  ])(
    "%s、表にある間に頼んでおく(閉じるときに頼んでも、間に合わないため)",
    async (_, onLine, act) => {
      server(answers());
      const register = vi.fn(async () => {});
      const { startSync, SYNC_TAG } = await load({
        onLine,
        serviceWorker: serviceWorker(register),
      });
      startSync();
      await idle();
      act();
      await idle();
      expect(register).toHaveBeenCalledExactlyOnceWith(SYNC_TAG);
    },
  );

  it("送れなかったら、表にある間に頼んでおく(送り直す前に閉じても、後で送れるように)", async () => {
    server(answers(500));
    silenceErrors();
    const register = vi.fn(async () => {});
    const { startSync, helpers, SYNC_TAG } = await load({
      serviceWorker: serviceWorker(register),
    });
    startSync();
    await idle();
    expect(register).not.toHaveBeenCalled();
    await helpers.saveMemo(helpers.memo("a"));
    await idle();
    expect(register).toHaveBeenCalledWith(SYNC_TAG);
  });

  it.each([
    ["画面が古い間", true],
    ["サインインが要る間", false],
  ])("%sは、閉じるときに何も頼まない(送っても断られるため)", async (_, signedIn) => {
    server(answers());
    const postMessage = vi.fn();
    const { startSync, markOutdated } = await load({
      signedIn,
      serviceWorker: { ready: Promise.resolve({}), controller: { postMessage } },
    });
    startSync();
    if (signedIn) markOutdated();
    browser.dispatch("pagehide");
    browser.setVisibility("hidden");
    expect(postMessage).not.toHaveBeenCalled();
  });

  it("画面を閉じるとき、残したものを送るよう頼む。サインアウトの間は頼まない", async () => {
    server(answers());
    const postMessage = vi.fn();
    const { startSync, pauseSync, resumeSync } = await load({
      serviceWorker: { ready: Promise.resolve({}), controller: { postMessage } },
    });
    startSync();
    await pauseSync();
    browser.dispatch("pagehide");
    browser.setVisibility("hidden");
    expect(postMessage).not.toHaveBeenCalled();

    browser.setVisibility("visible");
    resumeSync();
    browser.dispatch("pagehide");
    browser.setVisibility("hidden");
    expect(postMessage).toHaveBeenCalledOnce();
  });

  it("画面が裏にある間に積まれたら、ブラウザに送るよう頼む", async () => {
    server(answers());
    const register = vi.fn(async () => {});
    const { startSync, helpers, SYNC_TAG } = await load({
      visible: false,
      serviceWorker: serviceWorker(register),
    });
    startSync();
    await idle();

    await helpers.saveMemo(helpers.memo("a"));
    await idle();
    expect(register).toHaveBeenCalledWith(SYNC_TAG);
  });
});
