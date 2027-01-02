import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { silenceErrors } from "#shared/test/console";
import { holdDelete } from "#shared/test/held-delete";
import { loseConnection } from "#shared/test/lost-connection";
import { memoImage } from "#shared/test/memo";
import { changes, isPull, sends, server } from "#shared/test/server";
import { stubBrowser } from "../../test/browser";
import { EXPIRED, SIGNED_IN_KEY } from "./signed-in-mark";
import { idle, useFakeClock, advanceClock } from "../../test/clock";
import { gate } from "../../test/gate";
import { whenReadingAll } from "../../test/when-reading-all";
import { SIGN_OUT_WAIT_MS } from "../storage/edit-locks";
import { API_TIMEOUT_MS } from "#shared/api";
import { DAY_MS } from "#shared/time";
import { imageFile, resizeByName } from "../../test/images";
import type { Unsent } from "./sign-out";

// 縮める処理は差し替える(Node.js には、画像を描く仕組みがないため)
vi.mock("../images/resize", { spy: true });

// 画面の読み込み直し(location.reload)の代わり
const reload = vi.fn();

beforeEach(() => {
  // 送れなかったときの送り直しを、テストの後に残さないよう、偽の時計にする
  useFakeClock();
  // 同期の処理・サインインの状態は、ファイルの中に状態を持つため、テストごとに読み込み直す
  vi.resetModules();
});

// ブラウザの仕組みを置いてから、サインアウトと、それが使う状態・補助を読み込む
async function load() {
  const browser = stubBrowser();
  vi.stubGlobal("location", { reload });
  return {
    browser,
    ...(await import("./sign-out")),
    ...(await import("./session.svelte")),
    ...(await import("./unfinished-sign-out")),
    ...(await import("../memos/memos.svelte")),
    ...(await import("../memos/drafts.svelte")),
    ...(await import("../storage/retry-write")),
    ...(await import("../sync/sync")),
    ...(await import("../images/resize")),
    ...(await import("../sync/sync-status.svelte")),
    ...(await import("../images/viewer/viewer.svelte")),
    ...(await import("#shared/db")),
    helpers: await import("#shared/test/memos"),
    categoryHelpers: await import("#shared/test/categories"),
    imageHelpers: await import("#shared/test/images"),
  };
}

// サインアウト(POST /api/app/auth/sign-out)には signOut で、送る(PATCH・PUT 等)には send で、受け取りには空で応える
function answers({ signOut = 204, send = 204 }: { signOut?: number; send?: number } = {}) {
  return (url: string) => {
    if (url.endsWith("/auth/sign-out")) return signOut;
    if (isPull(url)) return changes();
    return send;
  };
}

// 送れていないメモ・カテゴリが count 件残っているという結果
function unsentMemos(count: number): Unsent {
  return { kind: "unsent", count, images: false, drafts: 0 };
}

// サインアウトした後に、端末に残っているメモと送信待ち。サインアウトしたタブの接続は閉じているため、読み込み直した接続で読む
async function storedAfterSignOut() {
  vi.resetModules();
  const { getAllMemos, getDrafts, getOutbox } = await import("#shared/db");
  return { memos: await getAllMemos(), outbox: await getOutbox(), drafts: await getDrafts() };
}

describe("サインアウトできたとき", () => {
  it("送信待ちを送ってから、サーバに伝え、端末のデータを全部消し、サインインが要る状態にして読み込み直す", async () => {
    const sent = server(answers());
    const { signOut, session, helpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));

    expect(await signOut()).toEqual({ kind: "ok" });
    // 送った後の受け取りは、ここでは数えない(同期ボタンと同じ送り方のため、2回受け取ることがある)
    expect(sends(sent.requests())).toEqual([
      "PATCH /api/app/memos/a",
      "POST /api/app/auth/sign-out",
    ]);
    expect(await storedAfterSignOut()).toEqual({ memos: [], outbox: [], drafts: [] });
    expect(session.signInRequired).toBe(true);
    // ほかのタブに、401 ではなくサインアウトと伝え、読み込み直させる(session.svelte.ts)
    expect(localStorage.getItem(SIGNED_IN_KEY)).toBeNull();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("送れないものを消してよいと確かめた後(discard)は、送らずに消す", async () => {
    const sent = server(answers({ send: 500 }));
    const { signOut, helpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));

    expect(await signOut({ discard: true })).toEqual({ kind: "ok" });
    expect(sent.requests()).toEqual(["POST /api/app/auth/sign-out"]);
    expect(await storedAfterSignOut()).toEqual({ memos: [], outbox: [], drafts: [] });
  });

  // 消すときに、このタブの接続も閉じるため、消した後の書き込みは失敗する。書き戻されないかだけを見ると、待たなくても通るため、
  // 受け取りが終わるまで、サーバに伝える(その後に消す)のを待つかを見る
  it("受け取りの最中なら、終わってから消す(受け取ったものを、消した後に書き戻さない)", async () => {
    const response = gate();
    const { signOut, startSync, helpers } = await load();
    const sent = server(async (url) => {
      if (isPull(url)) {
        await response.opened;
        return changes({ memos: [helpers.remoteMemo("x")], memosSeq: 1 });
      }
      return answers()(url);
    });
    startSync();
    await idle();

    const done = signOut({ discard: true });
    await idle();
    expect(sent.requests()).not.toContain("POST /api/app/auth/sign-out");
    response.open();
    expect(await done).toEqual({ kind: "ok" });
    expect(sent.requests()).toContain("POST /api/app/auth/sign-out");
    // 受け取りが端末に書き込み終えるのを待ってから確かめる(待たないと、書き戻しが起きる前に見てしまう)
    await idle();
    expect((await storedAfterSignOut()).memos).toEqual([]);
  });

  it("読み込み直すまでの間、このタブには、画面が古い・保存できないと出さない(閉じた後の保存は失敗するが、知らせない)", async () => {
    server(answers());
    silenceErrors();
    const { signOut, startSync, syncStatus, putMemo, helpers } = await load();
    startSync();
    expect(await signOut({ discard: true })).toEqual({ kind: "ok" });
    putMemo(helpers.memo("late"));
    await idle();
    expect([syncStatus.outdated, syncStatus.saveFailed]).toEqual([false, false]);
  });

  it("ほかのタブの端末への保存は、消した後には書き戻せない(つながりを閉じさせる)", async () => {
    server(answers());
    silenceErrors();
    // ほかのタブ(先に読み込み、つながりを開いておく)
    const otherTab = await load();
    await otherTab.getAllMemos();
    vi.resetModules();
    const { signOut } = await load();

    expect(await signOut({ discard: true })).toEqual({ kind: "ok" });
    otherTab.putMemo(otherTab.helpers.memo("late"));
    await idle();
    expect((await storedAfterSignOut()).memos).toEqual([]);
  });
});

describe("閉じたタブが保存し終えずに残したものがあるとき", () => {
  async function loadWithUnsaved() {
    const loaded = await load();
    await loaded.helpers.saveMemoSent(loaded.helpers.memo("a"));
    await loaded.categoryHelpers.saveCategorySent(loaded.categoryHelpers.category("c"));
    loaded.keepUnsaved({ store: "memos", id: "a", text: "残した文字", updatedAt: 1 });
    loaded.keepUnsaved({ store: "categories", id: "c", text: "残した名前", updatedAt: 1 });
    return loaded;
  }

  it("送ってから、サインアウトする", async () => {
    const sent = server(answers());
    const { signOut } = await loadWithUnsaved();
    expect(await signOut()).toEqual({ kind: "ok" });
    expect(sends(sent.requests()).toSorted()).toEqual([
      "PATCH /api/app/memos/a",
      "POST /api/app/auth/sign-out",
      "PUT /api/app/categories/c",
    ]);
  });

  it("読み込み直す前に外した画像も、受け取った後に外して送ってから、サインアウトする", async () => {
    const sent = server(answers());
    const { signOut, memos, helpers } = await load();
    await helpers.saveMemoSent({ ...helpers.memo("a"), images: [memoImage("i1")] });
    localStorage.setItem("meep:removed-images", JSON.stringify({ memoId: "a", ids: ["i1"] }));
    await memos.load();
    expect(await signOut()).toEqual({ kind: "ok" });
    expect(sends(sent.requests())).toEqual([
      "PATCH /api/app/memos/a",
      "POST /api/app/auth/sign-out",
    ]);
  });

  it("ほかの端末で直した本文を受け取ったら、残した文字で戻さずに、サインアウトする", async () => {
    const { signOut, helpers, keepUnsaved } = await load();
    await helpers.saveMemoSent(helpers.memo("a"));
    keepUnsaved({ store: "memos", id: "a", text: "残した文字", updatedAt: 1 });
    const newer = { memos: [helpers.remoteMemo("a", "ほかの端末で直した")], memosSeq: 1 };
    const sent = server((url) => (isPull(url) ? changes(newer) : answers()(url)));
    expect(await signOut()).toEqual({ kind: "ok" });
    expect(sends(sent.requests())).toEqual(["POST /api/app/auth/sign-out"]);
  });

  it("送れなければ、もう一度は送らず、送れていないものとして数える", async () => {
    silenceErrors();
    const sent = server(answers({ send: 500 }));
    const { signOut, helpers } = await loadWithUnsaved();
    await helpers.saveMemo(helpers.memo("z"));
    expect(await signOut()).toEqual(unsentMemos(3));
    expect(sends(sent.requests())).toEqual(["PATCH /api/app/memos/z"]);
  });

  it("残した文字がなければ、受け取るのは1度だけにする(待たせないように)", async () => {
    const sent = server(answers());
    const { signOut } = await load();
    await signOut();
    expect(sent.requests().filter(isPull)).toHaveLength(1);
  });

  it("端末に書けず、送信待ちに積めなくても(容量の不足等)、送れていないものとして数える", async () => {
    silenceErrors();
    server(answers());
    const { signOut, helpers } = await loadWithUnsaved();
    helpers.failWrites();
    expect(await signOut()).toEqual(unsentMemos(2));
  });

  it("ほかのタブの保存を待つ間に閉じたタブが残したものも、数える", async () => {
    silenceErrors();
    // 受け取れないため、残した文字は重ねられずに残る
    server((url) => (isPull(url) ? 500 : answers()(url)));
    const { signOut, helpers, keepUnsaved } = await load();
    await helpers.saveMemoSent(helpers.memo("a"));
    // 保存を待っているほかのタブ。閉じると、ロックが外れる
    const otherTab = gate();
    void navigator.locks.request("meep-pending-edits", { mode: "shared" }, () => otherTab.opened);
    const done = signOut();
    await idle();
    keepUnsaved({ store: "memos", id: "a", text: "残した文字", updatedAt: 1 });
    otherTab.open();
    expect(await done).toEqual(unsentMemos(1));
  });

  it("数えている間に、ほかのタブが同じメモを書いて、残した文字が送信待ちに替わっても、数える", async () => {
    silenceErrors();
    const { signOut, putMemo, helpers } = await loadWithUnsaved();
    server((url) => {
      if (!isPull(url)) return answers()(url);
      whenReadingAll("outbox", () => void putMemo(helpers.memo("a", "ほかのタブの本文")));
      return 500;
    });
    expect(await signOut()).toEqual(unsentMemos(2));
  });

  it("空にしたことを保存できていないメモは、空にして離れた後でも数える(サーバに前の本文が残るため)", async () => {
    server(answers());
    const { signOut, helpers, keepUnsaved } = await load();
    await helpers.saveMemoSent(helpers.memo("a"));
    helpers.failMemoWrites();
    silenceErrors();
    keepUnsaved({ store: "memos", id: "a", text: "", updatedAt: 1, leftEmpty: true });
    expect(await signOut()).toEqual(unsentMemos(1));
  });

  it("空にして離れたまま消し終えなかったメモは、数えない", async () => {
    server(answers());
    const { signOut, helpers, keepUnsaved } = await load();
    await helpers.saveMemoSent(helpers.memo("a", ""));
    helpers.failMemoWrites();
    silenceErrors();
    keepUnsaved({ store: "memos", id: "a", updatedAt: 1, leftEmpty: true });
    expect(await signOut()).toEqual({ kind: "ok" });
  });

  it("サインアウトすると、残した文字も端末から消える", async () => {
    server(answers());
    const { signOut, keepUnsaved } = await loadWithUnsaved();
    await signOut();
    // 消すために接続を閉じた後に残そうとしても、書かない(ほかのタブが、消した後に閉じたとき等)
    const errors = vi.spyOn(console, "error");
    keepUnsaved({ store: "memos", id: "a", text: "消した後の文字", updatedAt: 1 });
    await idle();
    expect(errors).not.toHaveBeenCalled();
    vi.resetModules();
    const next = await load();
    await next.helpers.saveMemo(next.helpers.memo("a"));
    await next.memos.takeUpUnsaved();
    expect(await next.getAllMemos()).toEqual([next.helpers.memo("a")]);
  });
});

describe("送れないものが残るとき", () => {
  it("消さずに、送れていないメモ・カテゴリの数を返す(サーバにも伝えない)", async () => {
    const sent = server(answers({ send: 500 }));
    silenceErrors();
    const { signOut, session, getAllMemos, helpers, categoryHelpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));
    await categoryHelpers.saveCategory(categoryHelpers.category("c"));

    expect(await signOut()).toEqual(unsentMemos(2));
    expect(sent.requests()).not.toContain("POST /api/app/auth/sign-out");
    expect(await getAllMemos()).toEqual([helpers.memo("a")]);
    expect(session.signInRequired).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it("ほかのタブで保存を待っている編集も、端末に書き終えてから数える(積む前に消さない)", async () => {
    server(answers({ send: 500 }));
    silenceErrors();
    // ほかのタブ(送り終えたメモを読み込み、直して、保存を待っている)
    const otherTab = await load();
    await otherTab.helpers.saveMemoSent(otherTab.helpers.memo("a"));
    await otherTab.memos.load();
    otherTab.memos.updateBody("a", "編集");
    vi.resetModules();
    const { signOut, getAllMemos, SAVE_DELAY_MS } = await load();

    // 保存を待つ間より先に、サインアウトが数えに進まないかを見るため、時計を進める前に一度待つ
    const done = signOut();
    await idle();
    await advanceClock(SAVE_DELAY_MS);
    expect(await done).toEqual(unsentMemos(1));
    expect((await getAllMemos()).map((memo) => memo.body)).toEqual(["編集"]);
  });

  it("送る間に、ほかのタブで端末に書けなくなった編集も数える", async () => {
    silenceErrors();
    const otherTab = await load();
    await otherTab.helpers.saveMemoSent(otherTab.helpers.memo("a"));
    await otherTab.memos.load();
    const received = gate();
    server(async (url) => {
      if (isPull(url)) await received.opened;
      return answers()(url);
    });
    vi.resetModules();
    const { signOut, SAVE_DELAY_MS } = await load();
    const done = signOut();
    await idle();
    otherTab.helpers.failWrites();
    otherTab.memos.updateBody("a", "書けない");
    await advanceClock(SAVE_DELAY_MS);
    received.open();
    await idle();
    await advanceClock(SIGN_OUT_WAIT_MS);
    expect(await done).toEqual(unsentMemos(1));
  });

  it("サーバに伝えた後は、もう確かめずに消す(その間にほかのタブで打った編集も、一緒に消える)", async () => {
    const response = gate();
    const sent = server(async (url) => {
      if (url.endsWith("/auth/sign-out")) await response.opened;
      return answers()(url);
    });
    const otherTab = await load();
    await otherTab.helpers.saveMemoSent(otherTab.helpers.memo("a"));
    await otherTab.memos.load();
    vi.resetModules();
    const { signOut, SAVE_DELAY_MS } = await load();

    const done = signOut();
    await idle();
    expect(sent.requests()).toContain("POST /api/app/auth/sign-out");
    otherTab.memos.updateBody("a", "編集");
    await advanceClock(SAVE_DELAY_MS);
    response.open();
    expect(await done).toEqual({ kind: "ok" });
    expect(await storedAfterSignOut()).toEqual({ memos: [], outbox: [], drafts: [] });
  });

  it.each([
    ["送り終えたメモ", 204, "saveMemoSent", "failWrites"],
    ["送れずに送信待ちにもあるメモ(1件と数える)", 500, "saveMemo", "failWrites"],
    ["打った文字だけは残せたメモ(1件と数える)", 204, "saveMemoSent", "failMemoWrites"],
  ] as const)(
    "ほかのタブで書けないままの編集は、待ちきれなければ送れていないメモとして数え、消してよいと確かめた後はサインアウトする(%s)",
    async (_, send, saved, fail) => {
      server(answers({ send }));
      silenceErrors();
      const otherTab = await load();
      await otherTab.helpers[saved](otherTab.helpers.memo("a"));
      await otherTab.memos.load();
      otherTab.helpers[fail]();
      otherTab.memos.updateBody("a", "書けなかった編集");
      await advanceClock(otherTab.SAVE_DELAY_MS);
      vi.resetModules();
      const { signOut } = await load();

      const done = signOut();
      await idle();
      await advanceClock(SIGN_OUT_WAIT_MS);
      expect(await done).toEqual(unsentMemos(1));
      // 消してよいと確かめた後は、もう待たない
      expect(await signOut({ discard: true })).toEqual({ kind: "ok" });
    },
  );

  it("書けなかった編集も、待つ間に書き直して書ければ、送ってからサインアウトする", async () => {
    const sent = server(answers());
    silenceErrors();
    const otherTab = await load();
    await otherTab.helpers.saveMemoSent(otherTab.helpers.memo("a"));
    await otherTab.memos.load();
    const freeSpace = otherTab.helpers.failWrites();
    otherTab.memos.updateBody("a", "書けなかった編集");
    await advanceClock(otherTab.SAVE_DELAY_MS);
    vi.resetModules();
    const { signOut, RETRY_DELAY_MS } = await load();

    const done = signOut();
    await idle();
    freeSpace();
    await advanceClock(RETRY_DELAY_MS);
    expect(await done).toEqual({ kind: "ok" });
    expect(sent.requests()).toContain("PATCH /api/app/memos/a");
  });

  it("送る間にサインインが要るようになったら(401)、確かめずに signInRequired を返す(何も消さず、サーバにも伝えない)", async () => {
    const sent = server(answers({ send: 401 }));
    silenceErrors();
    const { signOut, session, getAllMemos, getOutbox, helpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));

    expect(await signOut()).toEqual({ kind: "signInRequired" });
    expect(session.signInRequired).toBe(true);
    expect(sent.requests()).not.toContain("POST /api/app/auth/sign-out");
    expect(await getAllMemos()).toEqual([helpers.memo("a")]);
    expect(await getOutbox()).toHaveLength(1);
    expect(reload).not.toHaveBeenCalled();
  });

  it("送る間に 401 を受けたら、ほかのタブの編集をもう待たずに終える(サインインし直した後のサインアウトと重ならないように)", async () => {
    const { signOut } = await load();
    server((url) => {
      if (!isPull(url)) return answers()(url);
      void navigator.locks.request("meep-pending-edits", { mode: "shared" }, () => gate().opened);
      return 401;
    });
    expect(await signOut()).toEqual({ kind: "signInRequired" });
  });

  it("画像だけが残っていれば、数は 0(画像も黙って消さない)", async () => {
    server(answers({ send: 500 }));
    silenceErrors();
    const { signOut, imageHelpers } = await load();
    await imageHelpers.saveImage("i");

    expect(await signOut()).toEqual({ ...unsentMemos(1), count: 0, images: true });
  });

  describe("書く欄の書きかけ", () => {
    // タブを読み込み、全てのメモの書く欄に打つ
    async function tabWriting(body: string) {
      const tab = await load();
      const draft = tab.drafts.open(null);
      draft.body = body;
      await idle();
      return { ...tab, draft };
    }
    // 書きかけだけが残っている
    const onlyDrafts = (count: number): Unsent => ({
      ...unsentMemos(0),
      drafts: count,
    });

    it("このタブのものも、ほかのタブのものも数え、消さずに返す(サーバにも伝えない)", async () => {
      const sent = server(answers());
      await tabWriting("ほかのタブ");
      vi.resetModules();
      const { signOut, getDrafts } = await tabWriting("このタブ");

      expect(await signOut()).toEqual(onlyDrafts(2));
      expect(sent.requests()).not.toContain("POST /api/app/auth/sign-out");
      expect(await getDrafts()).toHaveLength(2);
      expect(reload).not.toHaveBeenCalled();
    });

    it("消してよいと確かめたら、ほかのタブで打ち続けていても、端末に残さない", async () => {
      server(answers());
      silenceErrors();
      const otherTab = await tabWriting("ほかのタブ");
      vi.resetModules();
      const { signOut } = await load();

      expect(await signOut()).toEqual(onlyDrafts(1));
      otherTab.draft.body = "確かめている間に打った";
      await idle();
      expect(await signOut({ discard: true })).toEqual({ kind: "ok" });
      otherTab.draft.body = "消した後に打った";
      await idle();
      expect(await storedAfterSignOut()).toEqual({ memos: [], outbox: [], drafts: [] });
    });

    it.each(["outbox", "meta"] as const)(
      "数えている間(%s を読んだとき)に、ほかのタブが追加しても、1度だけ数える",
      async (store) => {
        silenceErrors();
        const { signOut, draft, putMemo, helpers } = await tabWriting("書きかけ");
        server((url) => {
          if (!isPull(url)) return answers()(url);
          whenReadingAll(store, () => void putMemo(helpers.memo(draft.id, "書きかけ")));
          return 500;
        });
        expect(await signOut()).toEqual(onlyDrafts(1));
      },
    );

    it.each(["このタブ", "ほかのタブ"])(
      "%sで縮めている途中の画像は、縮め終えて書きかけに足すのを待って数える(黙って失わないように)",
      async (where) => {
        server(answers());
        const { drafts, resizeImage, ...tab } = await load();
        const file = imageFile("a.png");
        const resized = gate();
        onTestFinished(() => void vi.mocked(resizeImage).mockReset());
        vi.mocked(resizeImage).mockImplementation(async (f) => {
          await resized.opened;
          return resizeByName(f);
        });
        void drafts.open(null).attachments.add([file]);
        await idle();
        if (where === "ほかのタブ") vi.resetModules();
        const { signOut, getDrafts } = where === "ほかのタブ" ? await load() : tab;
        const done = signOut();
        await idle();
        resized.open();
        expect(await done).toEqual(onlyDrafts(1));
        expect((await getDrafts())[0].images).toHaveLength(1);
      },
    );

    it("2か所で縮めている画像は、片方が先に終わっても、もう片方も待つ", async () => {
      server(answers());
      const { signOut, drafts, resizeImage } = await load();
      onTestFinished(() => void vi.mocked(resizeImage).mockReset());
      const [first, second] = [gate(), gate()];
      vi.mocked(resizeImage)
        .mockImplementationOnce(() => first.opened.then(() => resizeByName(imageFile("a.png"))))
        .mockImplementationOnce(() => second.opened.then(() => resizeByName(imageFile("b.png"))));
      for (const category of [null, "c"])
        void drafts.open(category).attachments.add([imageFile("a.png")]);
      await idle();
      const done = signOut();
      first.open();
      await idle();
      second.open();
      expect(await done).toEqual(onlyDrafts(2));
    });

    it("縮めている間に、同じ書きかけに続けて選んだ画像も、全て縮め終えるまで待つ", async () => {
      server(answers());
      const { signOut, drafts, resizeImage, getDrafts } = await load();
      onTestFinished(() => void vi.mocked(resizeImage).mockReset());
      const [first, second] = [gate(), gate()];
      vi.mocked(resizeImage)
        .mockImplementationOnce(() => first.opened.then(() => resizeByName(imageFile("a.png"))))
        .mockImplementationOnce(() => second.opened.then(() => resizeByName(imageFile("b.png"))));
      const { attachments } = drafts.open(null);
      void attachments.add([imageFile("a.png")]);
      await idle();
      void attachments.add([imageFile("b.png")]);
      const done = signOut();
      first.open();
      await idle();
      expect(await Promise.race([done, "waiting"])).toBe("waiting");
      second.open();
      expect(await done).toEqual(onlyDrafts(1));
      expect((await getDrafts())[0].images).toHaveLength(2);
    });

    it("送る間に、ほかのタブで縮め始めた画像も、縮め終えるのを待って数える", async () => {
      const { drafts, resizeImage } = await load();
      onTestFinished(() => void vi.mocked(resizeImage).mockReset());
      const [received, resized] = [gate(), gate()];
      vi.mocked(resizeImage).mockImplementation((file) =>
        resized.opened.then(() => resizeByName(file)),
      );
      const sent = server(async (url) => {
        if (isPull(url)) await received.opened;
        return answers()(url);
      });
      vi.resetModules();
      const { signOut, getDrafts } = await load();
      const done = signOut();
      await idle();
      expect(sent.requests()).toHaveLength(1);
      void drafts.open(null).attachments.add([imageFile("a.png")]);
      await idle();
      received.open();
      await idle();
      expect(await Promise.race([done, "waiting"])).toBe("waiting");
      resized.open();
      expect(await done).toEqual(onlyDrafts(1));
      expect((await getDrafts())[0].images).toHaveLength(1);
    });

    it("一度も端末に書けていないものは、待ちきれなければ、送れていないメモとして数える", async () => {
      server(answers());
      silenceErrors();
      const { signOut, drafts, helpers } = await load();
      helpers.failWrites();
      const draft = drafts.open(null);
      draft.body = "書けない";
      await idle();
      const done = signOut();
      await idle();
      await advanceClock(SIGN_OUT_WAIT_MS);
      expect(await done).toEqual(unsentMemos(1));
    });

    it("端末に書けた後、直した分を書けていないものは、書きかけとしてだけ数える", async () => {
      server(answers());
      silenceErrors();
      const { signOut, draft, helpers } = await tabWriting("書けた");
      helpers.failWrites();
      draft.body = "書けない";
      await idle();
      const done = signOut();
      await idle();
      await advanceClock(SIGN_OUT_WAIT_MS);
      expect(await done).toEqual(onlyDrafts(1));
    });
  });
});

describe("サインアウトできなかったとき(何も消さず、同期を続ける)", () => {
  it("返事を待つ間に、ほかのタブがサインアウトを終え、サインインし直していたら、何も消さずに同期を再開する(サインインし直した端末のデータのため)", async () => {
    const response = gate();
    server(async (url) => {
      if (url.endsWith("/auth/sign-out")) await response.opened;
      return answers()(url);
    });
    const { signOut, session, syncNow, getAllMemos, helpers } = await load();
    const done = signOut({ discard: true });
    await idle();
    // ほかのタブのサインインと同じく、端末に残した印を消す
    await session.signIn("パスフレーズ");
    await helpers.saveMemo(helpers.memo("a"));
    response.open();
    expect(await done).toEqual({ kind: "failed" });
    expect(await getAllMemos()).toEqual([helpers.memo("a")]);
    expect(session.signInRequired).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    expect(await syncNow()).toBe("done");
  });

  it.each([
    ["画面が古い(409)なら、古い状態にする", 409, { kind: "outdated" }],
    ["サーバが失敗したら(500)", 500, { kind: "failed" }],
    ["サーバが断ったら(409 以外の 4xx)", 404, { kind: "failed" }],
  ])("%s", async (_, status, result) => {
    server(answers({ signOut: status }));
    silenceErrors();
    const { signOut, session, syncStatus, getAllMemos, helpers } = await load();
    await helpers.saveMemoSent(helpers.memo("a"));

    expect(await signOut()).toEqual(result);
    expect(syncStatus.outdated).toBe(status === 409);
    expect(await getAllMemos()).toEqual([helpers.memo("a")]);
    expect(session.signInRequired).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it("通信に失敗したら failed。止めていた同期は再開する", async () => {
    let offline = true;
    const sent = server((url) => {
      if (offline && url.endsWith("/auth/sign-out")) throw new TypeError("Failed to fetch");
      return answers()(url);
    });
    silenceErrors();
    const { signOut, syncNow, helpers } = await load();

    expect(await signOut()).toEqual({ kind: "failed" });
    offline = false;
    await helpers.saveMemo(helpers.memo("a"));
    expect(await syncNow()).toBe("done");
    expect(sent.requests()).toContain("PATCH /api/app/memos/a");
  });

  it("消してよいと確かめたとき、画像を送っている最中なら、その1枚だけを待ってサーバに伝える(何分も待たせないように)。サインアウトできなければ、残りを送る", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const first = gate();
    const sent = server(async (url) => {
      if (url.includes("/images/")) await first.opened;
      return answers({ signOut: 500 })(url);
    });
    const { signOut, startSync, getOutbox, imageHelpers } = await load();
    for (const id of ["i1", "i2", "i3"]) await imageHelpers.saveImage(id);
    startSync();
    await idle();
    const done = signOut({ discard: true });
    await idle();
    first.open();
    expect(await done).toEqual({ kind: "failed" });
    const requests = sends(sent.requests());
    const before = requests.slice(0, requests.indexOf("POST /api/app/auth/sign-out"));
    expect(before.every((request) => request.includes("/images/i1/"))).toBe(true);
    await idle();
    expect(await getOutbox()).toEqual([]);
    // 記録するのは、サーバの失敗だけ
    expect(errors).toHaveBeenCalledOnce();
  });

  it("数える前に 401 を受け、サインインし直していたら、続けない。同期は止めたままにしない", async () => {
    const sent = server(answers());
    const { signOut, session, syncNow } = await load();
    const editing = gate();
    void navigator.locks.request("meep-pending-edits", { mode: "shared" }, () => editing.opened);
    const done = signOut();
    await idle();
    session.requireSignIn();
    await session.signIn("パスフレーズ");
    editing.open();
    expect(await done).toEqual({ kind: "signInRequired" });
    expect(sent.requests()).not.toContain("POST /api/app/auth/sign-out");
    expect(await syncNow()).toBe("done");
  });

  it("消してよいと確かめた後、止めるのを待つ受け取りが 401 になったときも、サーバに伝えず、消さない。サインインし直したら、同期が続く", async () => {
    silenceErrors();
    const pull = gate();
    let status = 401;
    const sent = server(async (url) => {
      if (!isPull(url)) return answers()(url);
      await pull.opened;
      return status === 401 ? 401 : answers()(url);
    });
    const { signOut, session, startSync, resumeSync, syncNow, getAllMemos, helpers } = await load();
    await helpers.saveMemoSent(helpers.memo("a"));
    startSync();
    await idle();
    const done = signOut({ discard: true });
    await idle();
    pull.open();
    expect(await done).toEqual({ kind: "signInRequired" });
    expect(sends(sent.requests())).toEqual([]);
    expect(await getAllMemos()).toEqual([helpers.memo("a")]);
    status = 200;
    await session.signIn("パスフレーズ");
    resumeSync();
    expect(await syncNow()).toBe("done");
  });

  it("受け取るときに 401 を受けたら、残っているものがなくても、何も消さず、サーバにも伝えない(サインインが切れただけのため)", async () => {
    const sent = server((url) => (isPull(url) ? 401 : answers()(url)));
    const { signOut, getAllMemos, helpers } = await load();
    await helpers.saveMemoSent(helpers.memo("a"));
    expect(await signOut()).toEqual({ kind: "signInRequired" });
    expect(sends(sent.requests())).toEqual([]);
    expect(await getAllMemos()).toEqual([helpers.memo("a")]);
  });

  it("待つ間にサインインが要るようになり、待ちきれずにやめたときも、signInRequired を返す(隠れた画面に知らせを出さないように)", async () => {
    server(answers());
    silenceErrors();
    const { signOut, session } = await load();
    const { opened } = gate();
    void navigator.locks.request("meep-pending-edits", { mode: "shared" }, () => opened);
    const done = signOut();
    await idle();
    session.requireSignIn();
    expect(session.signingOut).toBe(false);
    // サインインし直した後でも、続けない
    await session.signIn("パスフレーズ");
    await advanceClock(SIGN_OUT_WAIT_MS);
    expect(await done).toEqual({ kind: "signInRequired" });
  });

  it("送信待ちを読めなければ、投げずに failed を返す(使えないままの画面にしないように)", async () => {
    server(answers());
    silenceErrors();
    const { signOut, session } = await load();
    vi.spyOn(IDBObjectStore.prototype, "getAll").mockImplementation(() => {
      throw new DOMException("Failed", "UnknownError");
    });
    expect(await signOut()).toEqual({ kind: "failed" });
    expect(session.signInRequired).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it("サーバに伝えた後に、端末のデータを消せなければ、サインイン画面にする(次に開いたときに消す)", async () => {
    server(answers());
    silenceErrors();
    const { signOut, session } = await load();
    vi.spyOn(indexedDB, "deleteDatabase").mockImplementationOnce(() => {
      throw new DOMException("Failed", "UnknownError");
    });
    expect(await signOut()).toEqual({ kind: "signInRequired" });
    expect(session.signInRequired).toBe(true);
    expect(reload).not.toHaveBeenCalled();
  });

  describe("オフラインと分かっているとき", () => {
    it("送れていないものがあっても確かめず、すぐ failed を返す(サーバに伝えられないため)", async () => {
      const sent = server(answers());
      const { signOut, helpers, session } = await load();
      await helpers.saveMemo(helpers.memo("a"));
      vi.stubGlobal("navigator", { ...navigator, onLine: false });
      const done = signOut();
      expect(session.signingOut).toBe(false);
      expect(await done).toEqual({ kind: "failed" });
      expect(await signOut({ discard: true })).toEqual({ kind: "failed" });
      expect(sent.requests()).toEqual([]);
    });

    it("送る間にオフラインになったときも、確かめない", async () => {
      silenceErrors();
      server(() => {
        vi.stubGlobal("navigator", { ...navigator, onLine: false });
        throw new TypeError("Failed to fetch");
      });
      const { signOut, helpers } = await load();
      await helpers.saveMemo(helpers.memo("a"));
      expect(await signOut()).toEqual({ kind: "failed" });
    });
  });
});

describe("ブラウザが、このタブの接続を閉じていたとき", () => {
  // メモ a を送れていないまま、接続を閉じられたタブ
  async function tabWithoutConnection() {
    const tab = await load();
    const memo = tab.helpers.memo("a");
    await tab.helpers.saveMemo(memo);
    await loseConnection(() => tab.getSeq("memos"));
    return { ...tab, memo };
  }

  it("送れていないものを、開き直して数える。消してよいと確かめた後に、また閉じられても、全部消す", async () => {
    server(answers({ send: 500 }));
    silenceErrors();
    const { signOut, getSeq } = await tabWithoutConnection();
    expect(await signOut()).toEqual(unsentMemos(1));
    await loseConnection(() => getSeq("memos"));
    expect(await signOut({ discard: true })).toEqual({ kind: "ok" });
    expect(await storedAfterSignOut()).toEqual({ memos: [], outbox: [], drafts: [] });
  });

  it("サインアウトできなければ、何も消さず、開き直してまた保存できる", async () => {
    server(answers({ signOut: 500 }));
    silenceErrors();
    const { signOut, getAllMemos, helpers, memo } = await tabWithoutConnection();
    expect(await signOut({ discard: true })).toEqual({ kind: "failed" });
    await helpers.saveMemo(helpers.memo("b"));
    expect(await getAllMemos()).toEqual([memo, helpers.memo("b")]);
  });
});

describe("サインアウトの最中(signingOut)は、画面を使えなくする", () => {
  it.each([
    ["サインアウトできた", 204, 204],
    ["送れないものが残った", 204, 500],
    ["サーバが失敗した", 500, 204],
    ["サインインが要るようになった", 204, 401],
  ])("始めてすぐ立て、%sら、下ろす", async (_, signOutStatus, send) => {
    server(answers({ signOut: signOutStatus, send }));
    silenceErrors();
    const { signOut, session, helpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));
    const done = signOut();
    expect(session.signingOut).toBe(true);
    await done;
    expect(session.signingOut).toBe(false);
  });

  it("まだ読み込んでいる、画像を大きく見る画面は、開くのをやめる(上に重なるため)", async () => {
    server(answers());
    const { signOut, viewer } = await load();
    viewer.open([{ blob: new Blob() }], 0);
    const done = signOut();
    expect(viewer.current).toBeNull();
    await done;
  });
});

describe("相手が応えなくても、必ず終わる(その間、画面を使えないため)", () => {
  // ほかのタブが、ロックを持ったままになる(ブラウザに止められた等)
  function holdElsewhere(name: string, mode: LockMode): void {
    const { opened } = gate();
    void navigator.locks.request(name, { mode }, () => opened);
  }

  it("サーバがサインアウトに応えなければ、打ち切って failed を返す", async () => {
    silenceErrors();
    server((url) => (url.endsWith("/auth/sign-out") ? new Promise(() => {}) : answers()(url)));
    const { signOut } = await load();
    const done = signOut();
    await idle();
    await advanceClock(API_TIMEOUT_MS);
    expect(await done).toEqual({ kind: "failed" });
  });

  it("ほかのタブが編集のロックを持ったままなら、待つのをやめて otherTab を返す(サーバには伝えない)", async () => {
    silenceErrors();
    const sent = server(answers());
    const { signOut } = await load();
    holdElsewhere("meep-pending-edits", "shared");
    const done = signOut();
    await idle();
    await advanceClock(SIGN_OUT_WAIT_MS);
    expect(await done).toEqual({ kind: "otherTab" });
    expect(sends(sent.requests())).toEqual([]);
  });

  describe("ほかのタブ・Service Worker が、送るロックを持ったまま(画像を何枚も送っている・ブラウザに止められた等)", () => {
    it.each([
      ["送れていないものがなければ、サインアウトする", false, { kind: "ok" }],
      ["送れていないものがあれば、確かめる", true, unsentMemos(1)],
    ])("待つのをやめて数え、%s", async (_, unsent, result) => {
      server(answers());
      const { signOut, helpers, SEND_WAIT_MS } = await load();
      if (unsent) await helpers.saveMemo(helpers.memo("a"));
      holdElsewhere("meep-send", "exclusive");
      const done = signOut();
      await idle();
      await advanceClock(SEND_WAIT_MS - 1);
      expect(await Promise.race([done, "waiting"])).toBe("waiting");
      await advanceClock(1);
      expect(await done).toEqual(result);
    });

    it("消してよいと確かめた後は、待たずにサーバに伝える。伝えられなければ、順番が来てから送る", async () => {
      silenceErrors();
      const sent = server(answers({ signOut: 500 }));
      const { signOut, startSync, helpers } = await load();
      await helpers.saveMemo(helpers.memo("a"));
      const { opened, open } = gate();
      void navigator.locks.request("meep-send", () => opened);
      startSync();
      await idle();
      expect(await signOut({ discard: true })).toEqual({ kind: "failed" });
      open();
      await idle();
      expect(sends(sent.requests())).toEqual([
        "POST /api/app/auth/sign-out",
        "PATCH /api/app/memos/a",
      ]);
    });

    it("2度目に送る前に取られても、待つのをやめて数える", async () => {
      const { signOut, helpers, keepUnsaved, SEND_WAIT_MS } = await load();
      await helpers.saveMemoSent(helpers.memo("a"));
      keepUnsaved({ store: "memos", id: "a", text: "残した文字", updatedAt: 1 });
      // 受け取りがロックを持つ間に、順番を待ち始める(残した文字を重ねて送るのは、その後)
      const sent = server((url) => {
        if (isPull(url)) holdElsewhere("meep-send", "exclusive");
        return answers()(url);
      });
      const done = signOut();
      await idle();
      expect(sent.requests()).toHaveLength(1);
      await advanceClock(SEND_WAIT_MS);
      expect(await done).toEqual(unsentMemos(1));
      expect(sends(sent.requests())).toEqual([]);
    });
  });

  it("ほかのタブがデータベースを閉じなければ、待つのをやめて、サインアウトを終える(中身は空にしてある)", async () => {
    server(answers());
    const { signOut, helpers, DELETE_WAIT_MS } = await load();
    await helpers.saveMemo(helpers.memo("a"));
    holdDelete();
    const done = signOut({ discard: true });
    await idle();
    expect(reload).not.toHaveBeenCalled();
    // この間に閉じても、次に開いたときに、メモを見せずに続ける
    expect(localStorage.getItem(SIGNED_IN_KEY)).toBe(EXPIRED);
    await advanceClock(DELETE_WAIT_MS);
    expect(await done).toEqual({ kind: "ok" });
    expect(reload).toHaveBeenCalledOnce();
    expect(await storedAfterSignOut()).toEqual({ memos: [], outbox: [], drafts: [] });
  });
});

describe("サーバの返事を失ったとき(サインアウトが済んだか分からない)", () => {
  // サーバはサインアウトを受け取るが、返事は届かない。その後の受け取りには pull で応える
  async function loseAnswer() {
    silenceErrors();
    let pull = 200;
    const sent = server((url) => {
      if (url.endsWith("/auth/sign-out")) throw new TypeError("Failed to fetch");
      return isPull(url) && pull !== 200 ? pull : answers()(url);
    });
    const loaded = await load();
    const answerPullWith = (status: number) => (pull = status);
    return { ...loaded, sent, answerPullWith };
  }

  it("できなかったと伝え、使い続けられる。済んでいたと分かったら(401)、その間に書いたものも全部消す", async () => {
    const { signOut, session, syncNow, getAllMemos, helpers, answerPullWith } = await loseAnswer();
    expect(await signOut({ discard: true })).toEqual({ kind: "failed" });
    await helpers.saveMemo(helpers.memo("a"));
    expect(session.signInRequired).toBe(false);
    expect(await getAllMemos()).toEqual([helpers.memo("a")]);
    answerPullWith(401);
    await syncNow();
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(await storedAfterSignOut()).toEqual({ memos: [], outbox: [], drafts: [] });
  });

  it("押し直したときに、済んでいたと分かっても、確かめずに全部消す", async () => {
    const { signOut, sent, helpers, answerPullWith } = await loseAnswer();
    await signOut({ discard: true });
    answerPullWith(401);
    await helpers.saveMemo(helpers.memo("a"));
    expect(await signOut()).toEqual({ kind: "signInRequired" });
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(sent.requests().filter((r) => r.endsWith("/sign-out"))).toHaveLength(1);
    expect(await storedAfterSignOut()).toEqual({ memos: [], outbox: [], drafts: [] });
  });

  it.each([
    [
      "後に送った受け取りに応えたら、済んでいなかったと見て、その後にサインインが切れても、残す",
      0,
      1,
    ],
    ["前に送った受け取りに応えても、まだ分からないため、後の 401 で消す", -1, 0],
  ])("届いたはずの頃より%s", async (_, offset, left) => {
    const { signOut, session, syncNow, ARRIVED_AFTER_MS, helpers, answerPullWith } =
      await loseAnswer();
    await signOut({ discard: true });
    await helpers.saveMemo(helpers.memo("a"));
    // 偽の時計を進めると、送り直し等の予約も動くため、時刻だけを変える
    vi.setSystemTime(Date.now() + ARRIVED_AFTER_MS + offset);
    expect(await syncNow()).toBe("done");
    answerPullWith(401);
    await syncNow();
    expect(session.signInRequired).toBe(true);
    if (left === 0) await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
    await idle();
    expect((await storedAfterSignOut()).memos).toHaveLength(left);
  });

  // answeredAt は、受け取りに応えた時刻(届いたはずの頃までの長さ ARRIVED_AFTER_MS の、何倍たったか)
  it.each([
    {
      name: "時計が大きく戻っても、次に応えたときから数えて、届いたはずの頃に応えたら、その後にサインインが切れても、メモを残す",
      ahead: 365 * DAY_MS,
      answeredAt: [0, 1],
      left: 1,
    },
    {
      name: "時計が大きく戻った後に1度応えただけなら、まだ届いていないかもしれないため、後の 401 でメモを消す",
      ahead: 365 * DAY_MS,
      answeredAt: [0],
      left: 0,
    },
    {
      name: "時計が戻っていなければ、途中で応えても、数え直さない",
      ahead: 0,
      answeredAt: [0.5, 1],
      left: 1,
    },
  ])("$name", async ({ ahead, answeredAt, left }) => {
    const { signOut, session, syncNow, ARRIVED_AFTER_MS, helpers, answerPullWith } =
      await loseAnswer();
    const now = Date.now();
    vi.setSystemTime(now + ahead);
    await signOut({ discard: true });
    await helpers.saveMemo(helpers.memo("a"));
    for (const times of answeredAt) {
      vi.setSystemTime(now + times * ARRIVED_AFTER_MS);
      expect(await syncNow()).toBe("done");
    }
    answerPullWith(401);
    await syncNow();
    expect(session.signInRequired).toBe(true);
    if (left === 0) await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
    await idle();
    expect((await storedAfterSignOut()).memos).toHaveLength(left);
  });

  it("押し直して、画面が古い(409)と断られても、前のサインアウトが済んでいたと分かったら(401)、消す", async () => {
    silenceErrors();
    let signOutStatus = 0;
    server((url) => {
      if (!url.endsWith("/auth/sign-out")) return isPull(url) ? 200 : 204;
      if (signOutStatus === 0) throw new TypeError("Failed to fetch");
      return signOutStatus;
    });
    const { signOut, session, helpers } = await load();
    await helpers.saveMemoSent(helpers.memo("a"));
    await signOut({ discard: true });
    signOutStatus = 409;
    expect(await signOut({ discard: true })).toEqual({ kind: "outdated" });
    session.requireSignIn();
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect((await storedAfterSignOut()).memos).toEqual([]);
  });

  it("届いたはずの頃より前に送った受け取りの返事が、その後に届いても、まだ分からないため、後の 401 で消す", async () => {
    silenceErrors();
    const response = gate();
    let pull: "held" | 401 = "held";
    server(async (url) => {
      if (url.endsWith("/auth/sign-out")) throw new TypeError("Failed to fetch");
      if (!isPull(url)) return 204;
      if (pull === 401) return 401;
      await response.opened;
      return changes();
    });
    const { signOut, syncNow, ARRIVED_AFTER_MS, unfinishedSignOut } = await load();
    await signOut({ discard: true });
    const received = syncNow();
    await idle();
    vi.setSystemTime(Date.now() + ARRIVED_AFTER_MS);
    response.open();
    expect(await received).toBe("done");
    expect(unfinishedSignOut.exists).toBe(true);
    pull = 401;
    await syncNow();
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
  });
});
