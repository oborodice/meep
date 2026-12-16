import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "#shared/test/server";
import { stubBrowser } from "../../test/browser";
import { idle, useFakeClock } from "../../test/clock";

// 画面の読み込み直し(location.reload)の代わり
const reload = vi.fn();

beforeEach(() => {
  // 送れなかったときの送り直しを、テストの後に残さないよう、偽の時計にする
  useFakeClock();
  // 同期の処理・サインインの状態は、ファイルの中に状態を持つため、テストごとに読み込み直す
  vi.resetModules();
});

afterEach(() => {
  vi.useRealTimers();
});

// ブラウザの仕組みを置いてから、サインアウトと、それが使う状態・補助を読み込む
async function load() {
  stubBrowser();
  vi.stubGlobal("location", { reload });
  return {
    ...(await import("./sign-out")),
    ...(await import("./session.svelte")),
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
    if (url.includes("/memos?since=")) return Response.json({ memos: [], seq: 0 });
    if (url.includes("/categories?since=")) return Response.json({ categories: [], seq: 0 });
    return send;
  };
}

// 開けるまで待たせる仕掛け。受け取りの最中を作るのに使う
function gate() {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { opened, open };
}

function silenceErrors() {
  return vi.spyOn(console, "error").mockImplementation(() => {});
}

describe("サインアウトできたとき", () => {
  it("送信待ちを送ってから、サーバーに伝え、端末のデータを全部消し、サインインが要る状態にして読み込み直す", async () => {
    const sent = server(answers());
    const { signOut, session, getAllMemos, getOutbox, helpers } = await load();
    await helpers.save(helpers.memo("a"));

    expect(await signOut()).toEqual({ kind: "ok" });
    // 送った後の受け取りは、ここでは数えない(同期ボタンと同じ送り方のため、2回受け取ることがある)
    expect(sent.requests().filter((request) => !request.includes("?since="))).toEqual([
      "PATCH /api/app/memos/a",
      "POST /api/app/auth/sign-out",
    ]);
    expect(await getAllMemos()).toEqual([]);
    expect(await getOutbox()).toEqual([]);
    expect(session.signInRequired).toBe(true);
    expect(reload).toHaveBeenCalledOnce();
  });

  it("送れないものを消してよいと確かめた後(discardUnsent)は、送らずに消す", async () => {
    const sent = server(answers({ send: 500 }));
    const { signOut, getAllMemos, getOutbox, helpers } = await load();
    await helpers.save(helpers.memo("a"));

    expect(await signOut({ discardUnsent: true })).toEqual({ kind: "ok" });
    expect(sent.requests()).toEqual(["POST /api/app/auth/sign-out"]);
    expect(await getAllMemos()).toEqual([]);
    expect(await getOutbox()).toEqual([]);
  });

  it("受け取りの最中なら、終わってから消す(受け取ったものを、消した後に書き戻さない)", async () => {
    const response = gate();
    const { signOut, startSync, getAllMemos, helpers } = await load();
    server(async (url) => {
      if (url.includes("/memos?since=")) {
        await response.opened;
        return Response.json({ memos: [helpers.remote("x")], seq: 1 });
      }
      return answers()(url);
    });
    startSync();
    await idle();

    const done = signOut({ discardUnsent: true });
    await idle();
    response.open();
    expect(await done).toEqual({ kind: "ok" });
    // 受け取りが端末に書き込み終えるのを待ってから確かめる(待たないと、書き戻しが起きる前に見てしまう)
    await idle();
    expect(await getAllMemos()).toEqual([]);
  });
});

describe("送れないものが残るとき", () => {
  it("消さずに、送れていないメモ・カテゴリの数を返す(サーバーにも伝えない)", async () => {
    const sent = server(answers({ send: 500 }));
    silenceErrors();
    const { signOut, session, getAllMemos, helpers, categoryHelpers } = await load();
    await helpers.save(helpers.memo("a"));
    await categoryHelpers.saveCategory(categoryHelpers.category("c"));

    expect(await signOut()).toEqual({ kind: "unsent", count: 2 });
    expect(sent.requests()).not.toContain("POST /api/app/auth/sign-out");
    expect(await getAllMemos()).toEqual([helpers.memo("a")]);
    expect(session.signInRequired).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it("画像だけが残っていれば、数は 0(画像も黙って消さない)", async () => {
    server(answers({ send: 500 }));
    silenceErrors();
    const { signOut, imageHelpers } = await load();
    await imageHelpers.saveImage("i");

    expect(await signOut()).toEqual({ kind: "unsent", count: 0 });
  });
});

describe("サインアウトできなかったとき(何も消さず、同期を続ける)", () => {
  it.each([
    ["画面が古い(409)なら、古い状態にする", 409, { kind: "outdated" }],
    ["サーバーが失敗したら(500)", 500, { kind: "failed" }],
    ["サーバーが断ったら(409 以外の 4xx)", 404, { kind: "failed" }],
  ])("%s", async (_, status, result) => {
    server(answers({ signOut: status }));
    silenceErrors();
    const { signOut, session, syncStatus, getAllMemos, helpers } = await load();
    await helpers.saveSent(helpers.memo("a"));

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
    await helpers.save(helpers.memo("a"));
    expect(await syncNow()).toBe(true);
    expect(sent.requests()).toContain("PATCH /api/app/memos/a");
  });
});
