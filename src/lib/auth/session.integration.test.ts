import { beforeEach, describe, expect, it, vi } from "vitest";
import { SIGN_IN_LOCKED_BODY } from "#shared/api";
import { silenceErrors } from "#shared/test/console";
import { server } from "#shared/test/server";
import { stubBrowser } from "../../test/browser";
import { EXPIRED, SIGNED_IN, SIGNED_IN_KEY } from "./signed-in-mark";
import { THEME_KEY } from "../theme/theme";

beforeEach(() => {
  // 読み込んだときの値を確かめるため、テストごとに読み込み直す
  vi.resetModules();
});

// サインインしたことがあるかを決めてから、サインインの状態と見張りの補助を読み込む(見張りの補助も、同じ Svelte を使うように一緒に読み込み直す)。
// expired なら、401 を受けた後の印にする
async function load(signedIn: boolean | "expired" = true) {
  const browser = stubBrowser({ signedIn: signedIn !== false });
  if (signedIn === "expired") localStorage.setItem(SIGNED_IN_KEY, EXPIRED);
  vi.stubGlobal("location", { reload });
  const { session } = await import("./session.svelte");
  const { watch, flushSync } = await import("../../test/watch.svelte");
  return { session, watch, flushSync, browser };
}

// 画面の読み込み直し(location.reload)の代わり
const reload = vi.fn();

// 失敗が続いたときの、サーバの 429。seconds は残りの秒数(Retry-After)
function locked(seconds: string): Response {
  return Response.json(SIGN_IN_LOCKED_BODY, { status: 429, headers: { "retry-after": seconds } });
}

describe("開いたとき", () => {
  it.each([
    ["印があれば、サインインは要らない", true, false],
    ["印がなければ、サインインが要る", false, true],
    ["401 を受けた後の印なら、サインインが要る", "expired" as const, true],
  ])("%s", async (_, signedIn, required) => {
    const { session } = await load(signedIn);
    expect(session.signInRequired).toBe(required);
  });
});

describe("サインインが要る状態にする(requireSignIn)", () => {
  it("印を 401 を受けた印に替え(サインアウトと見分けるため、消さない)、サインインが要る状態にする", async () => {
    const { session } = await load();
    session.requireSignIn();
    expect(session.signInRequired).toBe(true);
    expect(localStorage.getItem(SIGNED_IN_KEY)).toBe(EXPIRED);
  });
});

// サーバの返事を失ったサインアウト(sign-out.integration.test.ts が、本物のサインアウトから確かめる)の続き
describe("終えていないサインアウト", () => {
  async function loadUnfinished(signedIn: boolean | "expired" = true) {
    const loaded = await load(signedIn);
    const { unfinishedSignOut } = await import("./unfinished-sign-out");
    unfinishedSignOut.begin();
    const { getAllMemos } = await import("#shared/db");
    const { memo, saveMemo } = await import("#shared/test/memos");
    await saveMemo(memo("a"));
    return { ...loaded, unfinishedSignOut, getAllMemos, memo };
  }

  // 消したタブの接続は閉じているため、読み込み直した接続で読む
  async function storedMemos() {
    vi.resetModules();
    return (await import("#shared/db")).getAllMemos();
  }

  it("401 を受けたら、送れていないものも全部消し、印を消してほかのタブにも伝え、読み込み直すまで画面を使えなくする", async () => {
    const { session, unfinishedSignOut } = await loadUnfinished();
    session.requireSignIn();
    expect(session.finishingSignOut).toBe(true);
    // 消し終える前に閉じても、次に開いたときに、メモを見せずに続ける
    expect(localStorage.getItem(SIGNED_IN_KEY)).toBe(EXPIRED);
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(session.finishingSignOut).toBe(true);
    expect(unfinishedSignOut.exists).toBe(false);
    expect(localStorage.getItem(SIGNED_IN_KEY)).toBeNull();
    expect(await storedMemos()).toEqual([]);
  });

  it("消し終える前に閉じていたら、次に開いたときに続ける", async () => {
    const { session } = await loadUnfinished("expired");
    session.finishIfSignedOut();
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(await storedMemos()).toEqual([]);
  });

  it("開いたときに、済んだとまだ分かっていなければ、消さずに、いつもどおり使える", async () => {
    const { session, getAllMemos, memo } = await loadUnfinished();
    session.finishIfSignedOut();
    expect([session.finishingSignOut, session.signInRequired]).toEqual([false, false]);
    expect(await getAllMemos()).toEqual([memo("a")]);
  });

  it("サインインし直したら、続けない。その後にサインインが切れても、データを残す", async () => {
    server();
    const { session, getAllMemos, memo } = await loadUnfinished();
    await session.signIn("パスフレーズ");
    session.requireSignIn();
    expect(session.finishingSignOut).toBe(false);
    expect(await getAllMemos()).toEqual([memo("a")]);
  });

  it("消せなければ、読み込み直さずにサインイン画面を使えるようにし、次に開いたときにまた消す", async () => {
    silenceErrors();
    const { session, unfinishedSignOut } = await loadUnfinished();
    vi.spyOn(indexedDB, "deleteDatabase").mockImplementationOnce(() => {
      throw new DOMException("Failed", "UnknownError");
    });
    session.requireSignIn();
    await vi.waitFor(() => expect(session.finishingSignOut).toBe(false));
    expect(session.signInRequired).toBe(true);
    expect(reload).not.toHaveBeenCalled();
    expect(unfinishedSignOut.exists).toBe(true);
    expect(localStorage.getItem(SIGNED_IN_KEY)).toBe(EXPIRED);
  });
});

describe("パスフレーズでサインインする(signIn)", () => {
  it("パスフレーズを送り、成功したら印を付けて、サインインが要らない状態にする", async () => {
    const sent = server();
    const { session } = await load(false);

    expect(await session.signIn("パスフレーズ")).toEqual({ kind: "ok" });
    expect(sent.requests()).toEqual(["POST /api/app/auth/sign-in"]);
    expect(sent.bodies()).toEqual([{ passphrase: "パスフレーズ" }]);
    expect(sent.contentTypes()).toEqual(["application/json"]);
    expect(session.signInRequired).toBe(false);
    expect(localStorage.getItem(SIGNED_IN_KEY)).toBe(SIGNED_IN);
  });

  it("401 は、パスフレーズの誤り。サインインが要るまま", async () => {
    server(() => 401);
    const { session } = await load(false);
    expect(await session.signIn("違うパスフレーズ")).toEqual({ kind: "invalid" });
    expect(session.signInRequired).toBe(true);
    expect(localStorage.getItem(SIGNED_IN_KEY)).toBeNull();
  });

  it.each([
    ["上限を1文字超えるパスフレーズ(1001文字)への 400", 1001, 400],
    ["ずっと長いパスフレーズ(8192文字)への、中身を読まない 413", 8192, 413],
  ])("%s は、誤り。サインインが要るまま", async (_, length, status) => {
    server(() => status);
    const { session } = await load(false);
    expect(await session.signIn("a".repeat(length))).toEqual({ kind: "invalid" });
    expect(session.signInRequired).toBe(true);
  });

  // 受け付ける長さへの 413 は、サーバではなく、途中の何か(プロキシ等)が返すもの
  it.each([
    ["受け付ける長さ(1000文字)への 413", 1000, 413],
    ["長すぎるパスフレーズ(1001文字)への 500", 1001, 500],
  ])("%s は、長さのためではないため、誤りとは言わず、失敗にする", async (_, length, status) => {
    server(() => status);
    const { session } = await load(false);
    expect(await session.signIn("a".repeat(length))).toEqual({ kind: "failed" });
  });

  it("409 は、画面が古い。サインインが要るまま", async () => {
    server(() => 409);
    const { session } = await load(false);
    expect(await session.signIn("パスフレーズ")).toEqual({ kind: "outdated" });
    expect(session.signInRequired).toBe(true);
  });

  it.each([
    ["60秒", 1, "60"],
    ["61秒", 2, "61"],
    ["0秒", 1, "0"],
  ])(
    "失敗が続いたときの 429 は、しばらく受け付けない。残りの秒数が %s なら %d 分と出す(切り上げ、最低1分)",
    async (_, minutes, seconds) => {
      server(() => locked(seconds));
      const { session } = await load(false);
      expect(await session.signIn("パスフレーズ")).toEqual({ kind: "locked", minutes });
      expect(session.signInRequired).toBe(true);
    },
  );

  it.each([
    ["JSON ではない", "error code: 1027"],
    ["空の", ""],
    ["別の JSON の", '{"error":"Rate limited"}'],
  ])(
    "本文が%s 429(1日の上限を超えたときに Cloudflare が返すもの等)は、失敗が続いたとは言わず、ただの失敗にする",
    async (_, body) => {
      server(() => new Response(body, { status: 429, headers: { "retry-after": "60" } }));
      silenceErrors();
      const { session } = await load(false);
      expect(await session.signIn("パスフレーズ")).toEqual({ kind: "failed" });
      expect(session.signInRequired).toBe(true);
    },
  );

  it.each([400, 500])(
    "そのほかの応答(%d 等)は、失敗。通信の失敗ではないため、記録しない",
    async (status) => {
      server(() => status);
      const error = silenceErrors();
      const { session } = await load(false);
      expect(await session.signIn("パスフレーズ")).toEqual({ kind: "failed" });
      expect(error).not.toHaveBeenCalled();
      expect(session.signInRequired).toBe(true);
    },
  );

  it("通信の失敗は、記録して失敗にする", async () => {
    const failure = new TypeError("Failed to fetch");
    server(() => {
      throw failure;
    });
    const error = silenceErrors();
    const { session } = await load(false);
    expect(await session.signIn("パスフレーズ")).toEqual({ kind: "failed" });
    expect(error).toHaveBeenCalledWith(failure);
    expect(session.signInRequired).toBe(true);
  });
});

describe("ほかのタブで印が変わったとき", () => {
  it("サインアウトしたら(印が消えた)、読み込み直す。ほかのキーでは読み込み直さない", async () => {
    const { browser } = await load();
    browser.storageChanged(THEME_KEY);
    expect(reload).not.toHaveBeenCalled();
    browser.storageChanged(SIGNED_IN_KEY, { oldValue: SIGNED_IN });
    expect(reload).toHaveBeenCalledOnce();
  });

  it("サインアウトしたら、読み込み直すまでの間も、端末に保存しない(消したものを書き戻さないように)", async () => {
    const { browser } = await load();
    const { isClosed } = await import("#shared/db");
    browser.storageChanged(SIGNED_IN_KEY, { oldValue: SIGNED_IN });
    expect(isClosed()).toBe(true);
  });

  it("401 を受けても、読み込み直さず、このタブはサインインが要らないまま(使っている途中のままにするため)", async () => {
    const { session, browser } = await load();
    browser.storageChanged(SIGNED_IN_KEY, { oldValue: SIGNED_IN, newValue: EXPIRED });
    expect(reload).not.toHaveBeenCalled();
    expect(session.signInRequired).toBe(false);
  });

  // 読み込み直すと、ここで打っていたパスフレーズの続きが、開き直した画面の書く欄に入るため
  it.each([
    ["401 の後にサインインし直したら", "expired" as const, EXPIRED],
    ["サインアウトの後・初めてサインインしたら", false, null],
  ])(
    "%s、読み込み直さずにサインインが要らない状態にし、知らせる",
    async (_, signedIn, oldValue) => {
      const { session, browser } = await load(signedIn);
      const listener = vi.fn();
      session.onSignedInElsewhere(listener);
      browser.storageChanged(SIGNED_IN_KEY, { oldValue, newValue: SIGNED_IN });
      expect(reload).not.toHaveBeenCalled();
      expect(session.signInRequired).toBe(false);
      expect(listener).toHaveBeenCalledOnce();
    },
  );

  it("サインインが要らなくなったのが、ほかのタブのサインインのためかを覚える。その後にここでサインインしたら、違うとする", async () => {
    server();
    const { session, browser } = await load("expired");
    expect(session.signedInByOtherTab).toBe(false);
    browser.storageChanged(SIGNED_IN_KEY, { oldValue: EXPIRED, newValue: SIGNED_IN });
    expect(session.signedInByOtherTab).toBe(true);
    session.requireSignIn();
    await session.signIn("パスフレーズ");
    expect(session.signedInByOtherTab).toBe(false);
  });

  it("401 の後にサインインし直しても、このタブがサインインを求めていなければ、知らせない", async () => {
    const { session, browser } = await load();
    const listener = vi.fn();
    session.onSignedInElsewhere(listener);
    browser.storageChanged(SIGNED_IN_KEY, { oldValue: EXPIRED, newValue: SIGNED_IN });
    expect(reload).not.toHaveBeenCalled();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("画面に伝わる", () => {
  it("サインインが要るかの変化(サインインする・サインインが要る状態にする)が、画面に伝わる", async () => {
    server();
    const { session, watch, flushSync } = await load(false);
    const seen = watch(() => session.signInRequired);
    await session.signIn("パスフレーズ");
    flushSync();
    session.requireSignIn();
    flushSync();
    expect(seen).toEqual([true, false, true]);
  });

  it("サインアウトの最中かの変化が、画面に伝わる", async () => {
    const { session, watch, flushSync } = await load();
    const seen = watch(() => session.signingOut);
    session.signingOut = true;
    flushSync();
    session.signingOut = false;
    flushSync();
    expect(seen).toEqual([false, true, false]);
  });

  it("サインアウトを終えている最中かの変化が、画面に伝わる", async () => {
    const { session, watch, flushSync } = await load();
    const seen = watch(() => session.finishingSignOut);
    const finished = session.finishSignOut();
    flushSync();
    expect(seen).toEqual([false, true]);
    await finished;
  });
});
