import { beforeEach, describe, expect, it, vi } from "vitest";
import { silenceErrors } from "#shared/test/console";
import { server } from "#shared/test/server";
import { SIGNED_IN_KEY, stubBrowser } from "../../test/browser";
import { THEME_KEY } from "../theme/theme";

beforeEach(() => {
  // 読み込んだときの値を確かめるため、テストごとに読み込み直す
  vi.resetModules();
});

// サインインしたことがあるかを決めてから、サインインの状態と見張りの補助を読み込む(見張りの補助も、同じ Svelte を使うように一緒に読み込み直す)
async function load(signedIn = true) {
  const browser = stubBrowser({ signedIn });
  vi.stubGlobal("location", { reload });
  const { session } = await import("./session.svelte");
  const { watch, flushSync } = await import("../../test/watch.svelte");
  return { session, watch, flushSync, browser };
}

// 画面の読み込み直し(location.reload)の代わり
const reload = vi.fn();

// 429 の応答。seconds は残りの秒数(Retry-After)。省くと、付けない
function locked(seconds?: string): Response {
  return new Response(null, {
    status: 429,
    headers: seconds === undefined ? {} : { "retry-after": seconds },
  });
}

describe("開いたとき", () => {
  it.each([
    ["印があれば、サインインは要らない", true, false],
    ["印がなければ、サインインが要る", false, true],
  ])("%s", async (_, signedIn, required) => {
    const { session } = await load(signedIn);
    expect(session.signInRequired).toBe(required);
  });
});

describe("サインインが要る状態にする(requireSignIn)", () => {
  it("印を消し、サインインが要る状態にする", async () => {
    const { session } = await load();
    session.requireSignIn();
    expect(session.signInRequired).toBe(true);
    expect(localStorage.getItem(SIGNED_IN_KEY)).toBeNull();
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
    expect(localStorage.getItem(SIGNED_IN_KEY)).not.toBeNull();
  });

  it("401 は、パスフレーズの誤り。サインインが要るまま", async () => {
    server(() => 401);
    const { session } = await load(false);
    expect(await session.signIn("違うパスフレーズ")).toEqual({ kind: "invalid" });
    expect(session.signInRequired).toBe(true);
    expect(localStorage.getItem(SIGNED_IN_KEY)).toBeNull();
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
    ["付いていない", 1, undefined],
  ])(
    "429 は、しばらく受け付けない。残りの秒数が %s なら %d 分と出す(切り上げ、最低1分)",
    async (_, minutes, seconds) => {
      server(() => locked(seconds));
      const { session } = await load(false);
      expect(await session.signIn("パスフレーズ")).toEqual({ kind: "locked", minutes });
      expect(session.signInRequired).toBe(true);
    },
  );

  it.each([400, 500])("そのほかの応答(%d 等)は、失敗", async (status) => {
    server(() => status);
    const { session } = await load(false);
    expect(await session.signIn("パスフレーズ")).toEqual({ kind: "failed" });
    expect(session.signInRequired).toBe(true);
  });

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

describe("ほかのタブでサインイン・サインアウトしたとき", () => {
  it("印が変わったら、読み込み直す(サインアウトならサインイン画面に、サインインならメモの画面にする)", async () => {
    const { browser } = await load();
    browser.storageChanged(THEME_KEY);
    expect(reload).not.toHaveBeenCalled();
    browser.storageChanged(SIGNED_IN_KEY);
    expect(reload).toHaveBeenCalledOnce();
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
});
