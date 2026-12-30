import { beforeEach, describe, expect, it, vi } from "vitest";
import { silenceErrors } from "#shared/test/console";
import { memoImage } from "#shared/test/memo";
import { isMemoPull, isPull, sends, server } from "#shared/test/server";
import { stubBrowser } from "../../test/browser";
import { EXPIRED, SIGNED_IN, SIGNED_IN_KEY } from "./signed-in-mark";
import { idle, useFakeClock, advanceClock } from "../../test/clock";
import { gate } from "../../test/gate";
import { whenReadingAll } from "../../test/when-reading-all";
import { SIGN_OUT_WAIT_MS } from "../storage/edit-locks";
import type { Unsent } from "./sign-out";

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
    ...(await import("../memos/memos.svelte")),
    ...(await import("../memos/drafts.svelte")),
    ...(await import("../storage/retry-write")),
    ...(await import("../sync/sync")),
    ...(await import("../sync/sync-status.svelte")),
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
    if (isMemoPull(url)) return Response.json({ memos: [], seq: 0 });
    if (isPull(url)) return Response.json({ categories: [], seq: 0 });
    return send;
  };
}

// 送れていないメモ・カテゴリ(ids)。利用者が消してよいと確かめたものとして渡すのにも、残ったものと比べるのにも使う
function unsentMemos(...ids: string[]): Unsent {
  return { kind: "unsent", count: ids.length, images: false, drafts: 0, ids: new Set(ids) };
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

  it("送れないものを消してよいと確かめた後(confirmed)は、送らずに消す", async () => {
    const sent = server(answers({ send: 500 }));
    const { signOut, helpers } = await load();
    await helpers.saveMemo(helpers.memo("a"));

    expect(await signOut({ confirmed: unsentMemos("a") })).toEqual({ kind: "ok" });
    expect(sent.requests()).toEqual(["POST /api/app/auth/sign-out"]);
    expect(await storedAfterSignOut()).toEqual({ memos: [], outbox: [], drafts: [] });
  });

  // 消すときに、このタブの接続も閉じるため、消した後の書き込みは失敗する。書き戻されないかだけを見ると、待たなくても通るため、
  // 受け取りが終わるまで、サーバに伝える(その後に消す)のを待つかを見る
  it("受け取りの最中なら、終わってから消す(受け取ったものを、消した後に書き戻さない)", async () => {
    const response = gate();
    const { signOut, startSync, helpers } = await load();
    const sent = server(async (url) => {
      if (isMemoPull(url)) {
        await response.opened;
        return Response.json({ memos: [helpers.remoteMemo("x")], seq: 1 });
      }
      return answers()(url);
    });
    startSync();
    await idle();

    const done = signOut({ confirmed: unsentMemos() });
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
    expect(await signOut({ confirmed: unsentMemos() })).toEqual({ kind: "ok" });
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

    expect(await signOut({ confirmed: unsentMemos() })).toEqual({ kind: "ok" });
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
    const newer = { memos: [helpers.remoteMemo("a", "ほかの端末で直した")], seq: 1 };
    const sent = server((url) => (isMemoPull(url) ? Response.json(newer) : answers()(url)));
    expect(await signOut()).toEqual({ kind: "ok" });
    expect(sends(sent.requests())).toEqual(["POST /api/app/auth/sign-out"]);
  });

  it("送れなければ、もう一度は送らず、送れていないものとして数える", async () => {
    silenceErrors();
    const sent = server(answers({ send: 500 }));
    const { signOut, helpers } = await loadWithUnsaved();
    await helpers.saveMemo(helpers.memo("z"));
    expect(await signOut()).toEqual(unsentMemos("a", "c", "z"));
    expect(sends(sent.requests())).toEqual(["PATCH /api/app/memos/z"]);
  });

  it("残した文字がなければ、受け取るのは1度だけにする(待たせないように)", async () => {
    const sent = server(answers());
    const { signOut } = await load();
    await signOut();
    expect(sent.requests().filter(isMemoPull)).toHaveLength(1);
  });

  it("端末に書けず、送信待ちに積めなくても(容量の不足等)、送れていないものとして数える", async () => {
    silenceErrors();
    server(answers());
    const { signOut, helpers } = await loadWithUnsaved();
    helpers.failWrites();
    expect(await signOut()).toEqual(unsentMemos("a", "c"));
  });

  it("ほかのタブの保存を待つ間に閉じたタブが残したものも、数える", async () => {
    server(answers());
    const { signOut, helpers, keepUnsaved } = await load();
    await helpers.saveMemoSent(helpers.memo("a"));
    // 保存を待っているほかのタブ。閉じると、ロックが外れる
    const otherTab = gate();
    void navigator.locks.request("meep-pending-edits", { mode: "shared" }, () => otherTab.opened);
    const done = signOut({ confirmed: unsentMemos() });
    await idle();
    keepUnsaved({ store: "memos", id: "a", text: "残した文字", updatedAt: 1 });
    otherTab.open();
    expect(await done).toEqual({ ...unsentMemos("a"), signedOutOnServer: { signIns: 0 } });
  });

  it("数えている間に、ほかのタブが同じメモを書いて、残した文字が送信待ちに替わっても、数える", async () => {
    server(answers());
    const { signOut, putMemo, helpers } = await loadWithUnsaved();
    whenReadingAll("outbox", () => void putMemo(helpers.memo("a", "ほかのタブの本文")));
    expect(await signOut({ confirmed: unsentMemos() })).toEqual({
      ...unsentMemos("a", "c"),
      signedOutOnServer: { signIns: 0 },
    });
  });

  it("空にしたことを保存できていないメモは、空にして離れた後でも数える(サーバに前の本文が残るため)", async () => {
    server(answers());
    const { signOut, helpers, keepUnsaved } = await load();
    await helpers.saveMemoSent(helpers.memo("a"));
    helpers.failMemoWrites();
    silenceErrors();
    keepUnsaved({ store: "memos", id: "a", text: "", updatedAt: 1, leftEmpty: true });
    expect(await signOut()).toEqual(unsentMemos("a"));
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

    expect(await signOut()).toEqual(unsentMemos("a", "c"));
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
    expect(await done).toEqual(unsentMemos("a"));
    expect((await getAllMemos()).map((memo) => memo.body)).toEqual(["編集"]);
  });

  it("サーバに伝える間に、ほかのタブで打った編集も、消す前に数える(消してよいと確かめた後はサインアウトする)", async () => {
    const response = gate();
    const sent = server(async (url) => {
      if (url.endsWith("/auth/sign-out")) await response.opened;
      return answers()(url);
    });
    const otherTab = await load();
    await otherTab.helpers.saveMemoSent(otherTab.helpers.memo("a"));
    await otherTab.memos.load();
    vi.resetModules();
    const { signOut, getAllMemos, SAVE_DELAY_MS } = await load();

    const done = signOut();
    await idle();
    // 数え終えて、サーバの返事を待っている間に打つ
    expect(sent.requests()).toContain("POST /api/app/auth/sign-out");
    otherTab.memos.updateBody("a", "編集");
    response.open();
    await idle();
    await advanceClock(SAVE_DELAY_MS);
    const unsent = await done;
    expect(unsent).toEqual({
      ...unsentMemos("a"),
      signedOutOnServer: { signIns: 0 },
    });
    expect((await getAllMemos()).map((memo) => memo.body)).toEqual(["編集"]);
    expect(reload).not.toHaveBeenCalled();
    // サーバではサインアウトしているため、同期は止めたまま(送っても 401 になり、確かめる前にサインイン画面になる)
    await idle();
    expect(sent.requests()).not.toContain("PATCH /api/app/memos/a");
    expect(await signOut({ confirmed: unsent as Unsent })).toEqual({ kind: "ok" });
    // サーバではもうサインアウトが済んでいるため、もう一度は伝えない
    expect(sent.requests().filter((r) => r.endsWith("/auth/sign-out"))).toHaveLength(1);
  });

  it("サーバに伝えた後に見つかったものを残すと決めたら(keepUnsent)、消さずにサインイン画面にする", async () => {
    const response = gate();
    server(async (url) => {
      if (url.endsWith("/auth/sign-out")) await response.opened;
      return answers()(url);
    });
    const otherTab = await load();
    await otherTab.helpers.saveMemoSent(otherTab.helpers.memo("a"));
    await otherTab.memos.load();
    vi.resetModules();
    const { signOut, keepUnsent, session, getAllMemos, SAVE_DELAY_MS } = await load();

    const done = signOut();
    await idle();
    otherTab.memos.updateBody("a", "編集");
    response.open();
    await idle();
    await advanceClock(SAVE_DELAY_MS);
    const unsent = (await done) as Unsent;
    expect(unsent).toMatchObject({ kind: "unsent", signedOutOnServer: {} });
    keepUnsent(unsent);
    expect(session.signInRequired).toBe(true);
    expect((await getAllMemos()).map((memo) => memo.body)).toEqual(["編集"]);
    expect(reload).not.toHaveBeenCalled();
  });

  it("消してよいと確かめた後でも、サーバに伝える間に、ほかのタブで打った編集があれば、消さずにもう一度数を返す", async () => {
    const response = gate();
    const sent = server(async (url) => {
      if (url.endsWith("/auth/sign-out")) await response.opened;
      return answers({ send: 500 })(url);
    });
    silenceErrors();
    const otherTab = await load();
    // 送り終えたもの(saveMemoSent)は、送信待ちの先頭を消して作るため、送れていないものより先に保存する
    await otherTab.helpers.saveMemoSent(otherTab.helpers.memo("b"));
    await otherTab.helpers.saveMemo(otherTab.helpers.memo("a"));
    await otherTab.memos.load();
    vi.resetModules();
    const { signOut, getAllMemos, SAVE_DELAY_MS } = await load();

    const done = signOut({ confirmed: unsentMemos("a") });
    await idle();
    expect(sent.requests()).toContain("POST /api/app/auth/sign-out");
    otherTab.memos.updateBody("b", "編集");
    response.open();
    await idle();
    await advanceClock(SAVE_DELAY_MS);
    expect(await done).toEqual({
      ...unsentMemos("a", "b"),
      signedOutOnServer: { signIns: 0 },
    });
    expect((await getAllMemos()).map((memo) => memo.body).sort()).toEqual(["a", "編集"]);
    expect(reload).not.toHaveBeenCalled();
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
      await advanceClock(SIGN_OUT_WAIT_MS);
      const unsent = await done;
      expect(unsent).toEqual(unsentMemos("a"));
      // 消してよいと確かめた後も、サーバに伝えた後に数え直すため、もう一度待ちきる
      const discarded = signOut({ confirmed: unsent as Unsent });
      await idle();
      await advanceClock(SIGN_OUT_WAIT_MS);
      expect(await discarded).toEqual({ kind: "ok" });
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

  it("画像だけが残っていれば、数は 0(画像も黙って消さない)", async () => {
    server(answers({ send: 500 }));
    silenceErrors();
    const { signOut, imageHelpers } = await load();
    await imageHelpers.saveImage("i");

    expect(await signOut()).toEqual({ ...unsentMemos("i"), count: 0, images: true });
  });

  it.each([
    ["別のメモ", "memo"],
    ["画像", "image"],
  ] as const)(
    "確かめた後に、確かめたものが送れて、代わりに確かめていないもの(%s)が残れば、数が同じでも消さずに返す",
    async (_, kind) => {
      server(answers());
      const { signOut, getOutbox, helpers, imageHelpers } = await load();
      if (kind === "memo") await helpers.saveMemo(helpers.memo("b"));
      else await imageHelpers.saveImage("b");

      expect(await signOut({ confirmed: unsentMemos("a") })).toMatchObject({
        kind: "unsent",
        ids: new Set(["b"]),
        signedOutOnServer: {},
      });
      expect(await getOutbox()).toHaveLength(1);
      expect(reload).not.toHaveBeenCalled();
    },
  );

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
    const onlyDrafts = (...ids: string[]): Unsent => ({
      ...unsentMemos(...ids),
      count: 0,
      drafts: ids.length,
    });

    it("このタブのものも、ほかのタブのものも数え、消さずに返す(サーバにも伝えない)", async () => {
      const sent = server(answers());
      const otherTab = await tabWriting("ほかのタブ");
      vi.resetModules();
      const { signOut, draft, getDrafts } = await tabWriting("このタブ");

      expect(await signOut()).toEqual(onlyDrafts(draft.id, otherTab.draft.id));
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

      const unsent = (await signOut()) as Unsent;
      otherTab.draft.body = "確かめている間に打った";
      await idle();
      expect(await signOut({ confirmed: unsent })).toEqual({ kind: "ok" });
      otherTab.draft.body = "消した後に打った";
      await idle();
      expect(await storedAfterSignOut()).toEqual({ memos: [], outbox: [], drafts: [] });
    });

    it("サーバに伝える間に書き始めたものも、消す前に数える", async () => {
      const response = gate();
      server(async (url) => {
        if (url.endsWith("/auth/sign-out")) await response.opened;
        return answers()(url);
      });
      const otherTab = await load();
      const draft = otherTab.drafts.open(null);
      vi.resetModules();
      const { signOut } = await load();

      const done = signOut();
      await idle();
      draft.body = "書き始めた";
      await idle();
      response.open();
      expect(await done).toEqual({
        ...onlyDrafts(draft.id),
        signedOutOnServer: { signIns: 0 },
      });
    });

    it.each(["outbox", "meta"] as const)(
      "数えている間(%s を読んだとき)に、ほかのタブが追加しても、1度だけ数える",
      async (store) => {
        server(answers());
        const { signOut, draft, putMemo, helpers } = await tabWriting("書きかけ");
        whenReadingAll(store, () => void putMemo(helpers.memo(draft.id, "書きかけ")));
        expect(await signOut({ confirmed: unsentMemos() })).toEqual({
          ...onlyDrafts(draft.id),
          signedOutOnServer: { signIns: 0 },
        });
      },
    );

    it("一度も端末に書けていないものは、待ちきれなければ、送れていないメモとして数える", async () => {
      server(answers());
      silenceErrors();
      const { signOut, drafts, helpers } = await load();
      helpers.failWrites();
      const draft = drafts.open(null);
      draft.body = "書けない";
      await idle();
      const done = signOut();
      await advanceClock(SIGN_OUT_WAIT_MS);
      expect(await done).toEqual(unsentMemos(draft.id));
    });

    it("端末に書けた後、直した分を書けていないものは、書きかけとしてだけ数える", async () => {
      server(answers());
      silenceErrors();
      const { signOut, draft, helpers } = await tabWriting("書けた");
      helpers.failWrites();
      draft.body = "書けない";
      await idle();
      const done = signOut();
      await advanceClock(SIGN_OUT_WAIT_MS);
      expect(await done).toEqual(onlyDrafts(draft.id));
    });
  });

  // サーバに伝えた後に見つかったものを確かめている間に、ほかのタブが 401 を受けて、サインインし直したとき
  describe("確かめの答えを待つ間に、ほかのタブでサインインし直されたら", () => {
    async function signedOutOnServer() {
      const response = gate();
      const sent = server(async (url) => {
        if (url.endsWith("/auth/sign-out")) await response.opened;
        return answers()(url);
      });
      const otherTab = await load();
      await otherTab.helpers.saveMemoSent(otherTab.helpers.memo("a"));
      await otherTab.memos.load();
      vi.resetModules();
      const loaded = await load();

      const done = loaded.signOut();
      await idle();
      otherTab.memos.updateBody("a", "編集");
      response.open();
      await idle();
      await advanceClock(loaded.SAVE_DELAY_MS);
      const unsent = (await done) as Unsent;
      expect(unsent).toMatchObject({ kind: "unsent", signedOutOnServer: {} });
      loaded.browser.storageChanged(SIGNED_IN_KEY, { oldValue: SIGNED_IN, newValue: EXPIRED });
      loaded.browser.storageChanged(SIGNED_IN_KEY, { oldValue: EXPIRED, newValue: SIGNED_IN });
      return { ...loaded, sent, unsent };
    }

    it("消してよいと確かめても、サーバに伝え直さず(新しい端末の行を消さない)、何も消さずに signedInElsewhere を返し、同期を再開する", async () => {
      const { signOut, getAllMemos, sent, unsent } = await signedOutOnServer();

      expect(await signOut({ confirmed: unsent })).toEqual({ kind: "signedInElsewhere" });
      expect(sent.requests().filter((r) => r.endsWith("/auth/sign-out"))).toHaveLength(1);
      expect((await getAllMemos()).map((memo) => memo.body)).toEqual(["編集"]);
      expect(reload).not.toHaveBeenCalled();
      await idle();
      expect(sent.requests()).toContain("PATCH /api/app/memos/a");
    });

    it("やめたら(keepUnsent)、サインイン画面にせず(ほかのタブの印を EXPIRED にしない)、同期を再開する", async () => {
      const { keepUnsent, session, sent, unsent } = await signedOutOnServer();

      keepUnsent(unsent);
      expect(session.signInRequired).toBe(false);
      expect(localStorage.getItem(SIGNED_IN_KEY)).toBe(SIGNED_IN);
      await idle();
      expect(sent.requests()).toContain("PATCH /api/app/memos/a");
    });
  });
});

describe("サインアウトできなかったとき(何も消さず、同期を続ける)", () => {
  it("サーバに伝えた後に、ほかのタブでサインインし直されたら、何も消さずに signedInElsewhere を返し、同期を再開する(サインインし直した端末の行を、サーバに残さないように)", async () => {
    const response = gate();
    const sent = server(async (url) => {
      if (url.endsWith("/auth/sign-out")) await response.opened;
      return answers()(url);
    });
    const { signOut, browser, session, syncNow, getAllMemos, helpers } = await load();
    await helpers.saveMemoSent(helpers.memo("a"));

    const done = signOut({ confirmed: unsentMemos() });
    await idle();
    // ほかのタブは、サーバがこの端末を消した後に 401 を受け、サインインし直した
    browser.storageChanged(SIGNED_IN_KEY, { oldValue: SIGNED_IN, newValue: EXPIRED });
    browser.storageChanged(SIGNED_IN_KEY, { oldValue: EXPIRED, newValue: SIGNED_IN });
    response.open();
    expect(await done).toEqual({ kind: "signedInElsewhere" });
    expect(await getAllMemos()).toEqual([helpers.memo("a")]);
    expect(localStorage.getItem(SIGNED_IN_KEY)).toBe(SIGNED_IN);
    expect(session.signInRequired).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    await helpers.saveMemo(helpers.memo("b"));
    expect(await syncNow()).toBe("done");
    expect(sent.requests()).toContain("PATCH /api/app/memos/b");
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

  it.each([
    ["送信待ちを読めない", "getAll"],
    ["データベースを消せない", "deleteDatabase"],
  ] as const)(
    "端末のデータを扱えなければ(%s)、投げずに failed を返す(押したボタンを戻すため)",
    async (_, failing) => {
      server(answers());
      silenceErrors();
      const { signOut, session } = await load();
      const failure = () => {
        throw new DOMException("Failed", "UnknownError");
      };
      if (failing === "getAll")
        vi.spyOn(IDBObjectStore.prototype, "getAll").mockImplementation(failure);
      else vi.spyOn(indexedDB, "deleteDatabase").mockImplementationOnce(failure);

      expect(await signOut()).toEqual({ kind: "failed" });
      expect(session.signInRequired).toBe(false);
      expect(reload).not.toHaveBeenCalled();
    },
  );
});
