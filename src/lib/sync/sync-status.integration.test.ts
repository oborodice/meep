import { beforeEach, describe, expect, it, vi } from "vitest";
import { getOutbox, removeOutboxEntry } from "#shared/db";
import { silenceErrors } from "#shared/test/console";
import { saveImage } from "#shared/test/images";
import { memo, removeMemo, saveMemo, saveMemoSent } from "#shared/test/memos";
import { at } from "#shared/test/time";
import { DAY_MS } from "#shared/time";
import { stubBrowser, type Browser } from "../../test/browser";
import { useFakeClock, advanceClock } from "../../test/clock";
import { NOTICE_SHOWN_MS } from "../shown-for.svelte";
import { STALE_AFTER_DAYS } from "./stale";

// 送信待ちが長く残っているとする長さ
const STALE_AFTER_MS = STALE_AFTER_DAYS * DAY_MS;

// ブラウザの代わり。テストごとに load で置き直す
let browser: Browser;

beforeEach(() => {
  // 読み込んだときの値を確かめるため、テストごとに読み込み直す
  vi.resetModules();
});

// オンラインかを決めてから読み込む。見張りの補助も、同じ Svelte を使うように一緒に読み込み直す
async function load(onLine = true) {
  browser = stubBrowser({ onLine });
  const { syncStatus } = await import("./sync-status.svelte");
  const { watch, flushSync } = await import("../../test/watch.svelte");
  return { syncStatus, watch, flushSync };
}

describe("すぐには送れない理由(heldBy)", () => {
  it.each([
    [true, null],
    [false, "offline"],
  ])("開いたときは、ブラウザの見立て(navigator.onLine が %s)に合わせる", async (onLine, heldBy) => {
    const { syncStatus } = await load(onLine);
    expect(syncStatus.online).toBe(onLine);
    expect(syncStatus.heldBy).toBe(heldBy);
  });

  it("オフライン・オンラインの知らせで変わり、画面に伝わる", async () => {
    const { syncStatus, watch, flushSync } = await load();
    const seen = watch(() => syncStatus.heldBy);
    const online = watch(() => syncStatus.online);
    browser.dispatch("offline");
    flushSync();
    browser.dispatch("online");
    flushSync();
    expect(seen).toEqual([null, "offline", null]);
    expect(online).toEqual([true, false, true]);
  });

  it("前回送ったときに失敗したら、送れるまで理由にし、画面に伝わる", async () => {
    const { syncStatus, watch, flushSync } = await load();
    const seen = watch(() => syncStatus.heldBy);
    syncStatus.setFailing(true);
    flushSync();
    syncStatus.setFailing(false);
    flushSync();
    expect(seen).toEqual([null, "failing", null]);
  });

  it("重なったら、長く残っている・オフライン・失敗した、の順に先のものを返す", async () => {
    const { syncStatus } = await load();
    at(1_000);
    await saveMemo(memo("a"));
    syncStatus.setFailing(true);
    browser.dispatch("offline");
    expect(syncStatus.heldBy).toBe("offline");
    at(1_000 + STALE_AFTER_MS + 1);
    await syncStatus.refresh();
    expect(syncStatus.heldBy).toBe("stale");
    browser.dispatch("online");
    expect(syncStatus.heldBy).toBe("stale");
  });
});

describe("送信待ちの件数", () => {
  it("数え直すまでは0で、数え直すと送信待ちの件数になり、画面に伝わる", async () => {
    const { syncStatus, watch, flushSync } = await load();
    const seen = watch(() => syncStatus.pending);
    await saveMemo(memo("a"));
    await saveMemo(memo("b"));
    await removeMemo("b");
    flushSync();
    expect(seen).toEqual([0]);

    await syncStatus.refresh();
    flushSync();
    expect(seen).toEqual([0, 2]);
  });

  it("数えている間に何度頼まれても、終わってから1度だけ数え直し、その間に積まれたものも数える", async () => {
    const { syncStatus } = await load();
    // 端末を開いておく(この後は、読み始めるまで Promise だけで進む)
    await syncStatus.refresh();
    const readAll = vi.spyOn(IDBObjectStore.prototype, "getAll");
    const first = syncStatus.refresh();
    // Promise だけで進め、読み終える前(端末の返事は、順番を譲らないと来ない)に頼む
    while (readAll.mock.calls.length === 0) await Promise.resolve();
    const saved = saveMemo(memo("a"));
    const again: Promise<void>[] = [];
    for (let i = 0; i < 5; i++) {
      again.push(syncStatus.refresh());
      for (let turn = 0; turn < 10; turn++) await Promise.resolve();
    }
    expect(readAll).toHaveBeenCalledOnce();
    await Promise.all([first, saved, ...again]);
    expect(syncStatus.pending).toBe(1);
    expect(readAll).toHaveBeenCalledTimes(2);
  });

  it("画像は数えない(件数は、書いたメモ・カテゴリの数で伝える)", async () => {
    const { syncStatus } = await load();
    await saveImage("i");
    await saveMemo(memo("a"));
    await syncStatus.refresh();
    expect(syncStatus.pending).toBe(1);
  });

  it("画像だけが残っていても、画像があると分かり、送り終えたら戻る(メモを送った後に、画像を積み直したとき)", async () => {
    const { syncStatus, watch, flushSync } = await load();
    const seen = watch(() => syncStatus.imagesPending);
    await saveImage("i");
    await syncStatus.refresh();
    flushSync();
    expect(syncStatus.pending).toBe(0);
    expect(seen).toEqual([false, true]);

    const [sent] = await getOutbox();
    await removeOutboxEntry(sent);
    await syncStatus.refresh();
    flushSync();
    expect(seen).toEqual([false, true, false]);
  });
});

describe("送れるのを待っているメモ", () => {
  // b を送り終え、a を送信待ちに積み、数え直した後(saveMemoSent は送信待ちの先頭を送るため、b を先にする)
  async function loadWithPending(onLine = true) {
    const loaded = await load(onLine);
    await saveMemoSent(memo("b"));
    await saveMemo(memo("a"));
    await loaded.syncStatus.refresh();
    return loaded;
  }

  it("オフラインなら、送信待ちのメモだけが待っている", async () => {
    const { syncStatus } = await loadWithPending(false);
    expect(syncStatus.isWaiting("a")).toBe(true);
    expect(syncStatus.isWaiting("b")).toBe(false);
  });

  it("前回送ったときに失敗したら、送信待ちのメモは待っている", async () => {
    const { syncStatus } = await loadWithPending();
    syncStatus.setFailing(true);
    expect(syncStatus.isWaiting("a")).toBe(true);
  });

  it("ほかのタブを長く待っているだけなら、待っていない(そのタブが、もう送ったかもしれないため)", async () => {
    const { syncStatus } = await loadWithPending();
    syncStatus.setWaitingLong(true);
    expect(syncStatus.isWaiting("a")).toBe(false);
  });

  it("つながっていて送れていても、送信待ちが長く残っていれば、待っている(裏で詰まっていても、どのメモか分かるように)", async () => {
    at(1_000);
    const { syncStatus } = await loadWithPending();
    at(1_000 + STALE_AFTER_MS + 1);
    await syncStatus.refresh();
    expect(syncStatus.isWaiting("a")).toBe(true);
    expect(syncStatus.isWaiting("b")).toBe(false);
  });

  it("つながっていて送れているなら、送信待ちでも待っていない(送っている途中で、すぐ終わるため)", async () => {
    const { syncStatus } = await loadWithPending();
    expect(syncStatus.isWaiting("a")).toBe(false);
  });

  it("数え直して送信待ちから消えたら、待っていない。画面に伝わる", async () => {
    const { syncStatus, watch, flushSync } = await loadWithPending(false);
    const seen = watch(() => syncStatus.isWaiting("a"));
    await saveMemoSent(memo("a"));
    await syncStatus.refresh();
    flushSync();
    expect(seen).toEqual([true, false]);
  });
});

describe("送信待ちが長く残っているか", () => {
  const QUEUED = 1_000;

  it("積んでから決めた長さちょうどまでは残っていないとし、それを過ぎたら残っているとする。画面に伝わる", async () => {
    const { syncStatus, watch, flushSync } = await load();
    const seen = watch(() => syncStatus.heldBy);
    at(QUEUED);
    await saveMemo(memo("a"));
    at(QUEUED + STALE_AFTER_MS);
    await syncStatus.refresh();
    flushSync();
    expect(syncStatus.heldBy).toBe(null);
    at(QUEUED + STALE_AFTER_MS + 1);
    await syncStatus.refresh();
    flushSync();
    expect(seen).toEqual([null, "stale"]);
  });

  it("送り終えて数え直したら、残っていないとする", async () => {
    const { syncStatus } = await load();
    at(QUEUED);
    await saveMemo(memo("a"));
    at(QUEUED + STALE_AFTER_MS + 1);
    await syncStatus.refresh();
    expect(syncStatus.heldBy).toBe("stale");
    await saveMemoSent(memo("a"));
    await syncStatus.refresh();
    expect(syncStatus.heldBy).toBe(null);
  });

  describe("積んだときに端末の時計が進んでいたら(積んだ時刻が今より先)", () => {
    const AHEAD = 3 * DAY_MS;

    it("初めて数え直したときから数える(時計が進んでいた分、遅れないように)", async () => {
      const { syncStatus } = await load();
      at(QUEUED + AHEAD);
      await saveMemo(memo("a"));
      at(QUEUED);
      await syncStatus.refresh();
      at(QUEUED + STALE_AFTER_MS);
      await syncStatus.refresh();
      expect(syncStatus.heldBy).toBe(null);
      at(QUEUED + STALE_AFTER_MS + 1);
      await syncStatus.refresh();
      expect(syncStatus.heldBy).toBe("stale");
    });

    it("送り終えて積み直したものは、積み直した後に初めて見たときから数える", async () => {
      const { syncStatus } = await load();
      at(QUEUED + AHEAD);
      await saveMemo(memo("a"));
      at(QUEUED);
      await syncStatus.refresh();
      await saveMemoSent(memo("a"));
      at(QUEUED + AHEAD + 1);
      await saveMemo(memo("a"));
      at(QUEUED + STALE_AFTER_MS + 1);
      await syncStatus.refresh();
      expect(syncStatus.heldBy).toBe(null);
    });
  });
});

it("数え直すときに端末を読めなければ、記録して前のままにする(投げない。待たずに呼ぶ所が多く、受け取る所がないため)", async () => {
  const { syncStatus } = await load();
  const error = silenceErrors();
  const failure = new DOMException("Failed", "UnknownError");
  vi.spyOn(IDBObjectStore.prototype, "getAll").mockImplementationOnce(() => {
    throw failure;
  });
  await expect(syncStatus.refresh()).resolves.toBeUndefined();
  expect(error).toHaveBeenCalledWith(failure);
});

describe("受け取れなかったか(receiveFailing)", () => {
  it("開いたときは立っておらず、立てる・下ろすと画面に伝わる", async () => {
    const { syncStatus, watch, flushSync } = await load();
    const seen = watch(() => syncStatus.receiveFailing);
    syncStatus.setReceiveFailing(true);
    flushSync();
    syncStatus.setReceiveFailing(false);
    flushSync();
    expect(seen).toEqual([false, true, false]);
  });
});

it("ほかのタブを長く待っているかは、開いたときは立っておらず、立てる・下ろすと画面に伝わる", async () => {
  const { syncStatus, watch, flushSync } = await load();
  const seen = watch(() => syncStatus.waitingLong);
  syncStatus.setWaitingLong(true);
  flushSync();
  syncStatus.setWaitingLong(false);
  flushSync();
  expect(seen).toEqual([false, true, false]);
});

describe("端末に保存できなかったか", () => {
  it("書けていないメモ・カテゴリと、書けなかった画像の、どちらかが残る間は立ったまま", async () => {
    const { syncStatus } = await load();
    expect(syncStatus.saveFailed).toBe(false);
    syncStatus.setWritesFailing(true);
    syncStatus.setImageSaveFailed(true);
    syncStatus.setImageSaveFailed(false);
    expect(syncStatus.saveFailed).toBe(true);
    syncStatus.setImageSaveFailed(true);
    syncStatus.setWritesFailing(false);
    expect(syncStatus.saveFailed).toBe(true);
    syncStatus.setImageSaveFailed(false);
    expect(syncStatus.saveFailed).toBe(false);
  });
});

describe("受け取った分を端末に保存できなかったか", () => {
  it("保存の失敗として画面に伝わり、書いて保存できても戻らず、受け取れたら戻る", async () => {
    const { syncStatus, watch, flushSync } = await load();
    const seen = watch(() => syncStatus.saveFailed);
    syncStatus.setReceiveSaveFailed();
    flushSync();
    syncStatus.setWritesFailing(false);
    syncStatus.setImageSaveFailed(false);
    flushSync();
    syncStatus.received();
    flushSync();
    expect(seen).toEqual([false, true, false]);
  });

  it("このタブで書いたものの保存の失敗(ownSaveFailed)には数えない", async () => {
    const { syncStatus } = await load();
    syncStatus.setReceiveSaveFailed();
    expect(syncStatus.ownSaveFailed).toBe(false);
    syncStatus.setWritesFailing(true);
    expect(syncStatus.ownSaveFailed).toBe(true);
    syncStatus.setWritesFailing(false);
    syncStatus.setImageSaveFailed(true);
    expect(syncStatus.ownSaveFailed).toBe(true);
    expect(syncStatus.writesFailing).toBe(false);
  });
});

describe("画面が古いか", () => {
  it("開いたときは古くなく、古いとすると画面に伝わる", async () => {
    const { syncStatus, watch, flushSync } = await load();
    const seen = watch(() => syncStatus.outdated);
    syncStatus.setOutdated();
    flushSync();
    expect(seen).toEqual([false, true]);
  });
});

describe("同期ボタンを押した結果", () => {
  beforeEach(() => {
    useFakeClock();
  });

  it("開いたときはなく、出すと画面に伝わり、しばらくしたら消える", async () => {
    const { syncStatus, watch, flushSync } = await load();
    const seen = watch(() => syncStatus.result);
    syncStatus.showResult("done");
    flushSync();
    await advanceClock(NOTICE_SHOWN_MS - 1);
    flushSync();
    expect(seen).toEqual([null, "done"]);
    await advanceClock(1);
    flushSync();
    expect(seen).toEqual([null, "done", null]);
  });

  it("出している間に消したら、すぐに消え、画面に伝わる", async () => {
    const { syncStatus, watch, flushSync } = await load();
    const seen = watch(() => syncStatus.result);
    syncStatus.showResult("done");
    flushSync();
    syncStatus.clearResult();
    flushSync();
    expect(seen).toEqual([null, "done", null]);
  });

  it("できなかったら、できなかったとし、時間がたっても消さず、次に受け取れたら消す(読み終える前・気付く前に消えないように)", async () => {
    const { syncStatus, watch, flushSync } = await load();
    const seen = watch(() => syncStatus.result);
    syncStatus.showResult("notReceived");
    flushSync();
    await advanceClock(NOTICE_SHOWN_MS * 10);
    flushSync();
    expect(seen).toEqual([null, "failed"]);
    syncStatus.received();
    flushSync();
    expect(seen).toEqual([null, "failed", null]);
  });

  it.each([
    ["送れなくて", true, "failed"],
    ["オフラインで送れなくて", false, "offline"],
  ])(
    "%sできなかったのなら、送れたら消す(送れていない知らせが消えたとたんに、古い結果が出ないように)",
    async (_, onLine, result) => {
      const { syncStatus, watch, flushSync } = await load(onLine);
      const seen = watch(() => syncStatus.result);
      syncStatus.setFailing(true);
      syncStatus.showResult("notSent");
      // 送り直しても、また送れなかった
      syncStatus.setFailing(true);
      flushSync();
      syncStatus.setFailing(false);
      flushSync();
      expect(seen).toEqual([null, result, null]);
    },
  );

  it("送れなくてできなかったのなら、ほかのタブ・Service Worker が全部送り終えたと分かったときも消す", async () => {
    const { syncStatus } = await load();
    await saveMemo(memo("a"));
    await saveImage("b");
    syncStatus.setFailing(true);
    syncStatus.showResult("notSent");
    const [first, second] = await getOutbox();
    await removeOutboxEntry(first);
    await syncStatus.refresh();
    expect(syncStatus.result).toBe("failed");
    await removeOutboxEntry(second);
    await syncStatus.refresh();
    expect(syncStatus.result).toBe(null);
  });

  it("受け取れなくてできなかったのなら、送れても消さない(まだ受け取れていないかもしれないため)", async () => {
    const { syncStatus } = await load();
    syncStatus.showResult("notReceived");
    syncStatus.setFailing(false);
    await syncStatus.refresh();
    expect(syncStatus.result).toBe("failed");
  });

  it("オンラインでできなかったら、後でオフラインになっても、オフラインのためとはしない", async () => {
    const { syncStatus } = await load();
    syncStatus.showResult("notReceived");
    browser.dispatch("offline");
    expect(syncStatus.result).toBe("failed");
  });

  it("オフラインでできなかったら、オフラインとし、オンラインに戻っても、次に受け取れるまで消さない(戻った後の同期も、できないことがあるため)", async () => {
    const { syncStatus, watch, flushSync } = await load();
    const seen = watch(() => syncStatus.result);
    browser.dispatch("offline");
    syncStatus.showResult("notReceived");
    flushSync();
    browser.dispatch("online");
    flushSync();
    expect(seen).toEqual([null, "offline"]);
    syncStatus.received();
    flushSync();
    expect(seen).toEqual([null, "offline", null]);
  });

  it("受け取れても、できた結果は消さない(しばらくしたら消える)", async () => {
    const { syncStatus } = await load();
    syncStatus.showResult("done");
    syncStatus.received();
    expect(syncStatus.result).toBe("done");
    await advanceClock(NOTICE_SHOWN_MS);
    expect(syncStatus.result).toBe(null);
  });

  it("できたを出している間にできなかったを出したら、できたの時間では消さない", async () => {
    const { syncStatus } = await load();
    syncStatus.showResult("done");
    await advanceClock(NOTICE_SHOWN_MS - 1);
    syncStatus.showResult("notReceived");
    await advanceClock(NOTICE_SHOWN_MS);
    expect(syncStatus.result).toBe("failed");
  });

  it("できなかったを出している間にできたを出したら、そこから数えて消す", async () => {
    const { syncStatus } = await load();
    syncStatus.showResult("notReceived");
    await advanceClock(NOTICE_SHOWN_MS);
    syncStatus.showResult("done");
    await advanceClock(NOTICE_SHOWN_MS - 1);
    expect(syncStatus.result).toBe("done");
    await advanceClock(1);
    expect(syncStatus.result).toBe(null);
  });
});
