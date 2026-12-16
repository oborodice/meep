import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { resumeSync } from "../sync/sync";
import LoginForm from "./LoginForm.svelte";
import { type LoginResult, session } from "./session.svelte";

// ログインと同期の再開の行き先。サーバーとのやり取りは、session と sync のテストで確かめている
vi.mock("./session.svelte", () => ({ session: { login: vi.fn() } }));
vi.mock("../sync/sync", () => ({ resumeSync: vi.fn() }));

const passphrase = page.getByLabelText("合言葉");
const loginButton = page.getByRole("button", { name: "ログイン" });
const alert = page.getByRole("alert");
// 入れる合言葉
const TYPED = "合言葉です";

// 合言葉を入れてログインする。サーバーの返事は result
async function logIn(result: LoginResult) {
  vi.mocked(session.login).mockResolvedValue(result);
  await userEvent.fill(passphrase, TYPED);
  await userEvent.click(loginButton);
}

// ログインの返事を止めておく。返す関数を返す
function holdLogin(): (result: LoginResult) => void {
  const { promise, resolve } = Promise.withResolvers<LoginResult>();
  vi.mocked(session.login).mockReturnValue(promise);
  return resolve;
}

it("見出しに、アプリの名前(設定の名前。テストでは Test App)を出す", async () => {
  await render(LoginForm);
  await expect.element(page.getByRole("heading", { level: 1 })).toHaveTextContent("Test App");
});

describe("ログインの結果", () => {
  it("通ったら、合言葉の欄を空にし、同期を再開する", async () => {
    await render(LoginForm);
    await logIn({ kind: "ok" });
    expect(session.login).toHaveBeenCalledExactlyOnceWith(TYPED);
    await expect.element(passphrase).toHaveValue("");
    expect(resumeSync).toHaveBeenCalledOnce();
    await expect.element(alert).not.toBeInTheDocument();
  });

  it.each<[string, LoginResult, string]>([
    ["合言葉が違う", { kind: "invalid" }, "合言葉が違います。"],
    [
      "失敗が続いた(あと何分待つかを出す)",
      { kind: "locked", minutes: 15 },
      "失敗が続いたため、しばらくログインできません。15分ほど待ってから、再度試してください。",
    ],
    // 文言の終わりに、更新ボタン(「更新する」)が続く
    ["画面が古い", { kind: "outdated" }, "新しいバージョンがあります。更新する"],
    [
      "通信できない等",
      { kind: "failed" },
      "ログインできませんでした。通信の状態を確認し、再度試してください。",
    ],
  ])("%sときは、そう伝え、打ち直せるよう合言葉を残す", async (_, result, message) => {
    await render(LoginForm);
    await logIn(result);
    await expect.element(alert).toHaveTextContent(message);
    await expect.element(passphrase).toHaveValue(TYPED);
    expect(resumeSync).not.toHaveBeenCalled();
  });
});

describe("更新ボタン", () => {
  // 文言の終わりに続けて置く
  const updateButton = alert.getByRole("button", { name: "更新する" });

  it("画面が古いときは、出す", async () => {
    await render(LoginForm);
    await logIn({ kind: "outdated" });
    await expect.element(updateButton).toBeVisible();
  });

  it("ほかの失敗では、出さない", async () => {
    await render(LoginForm);
    await logIn({ kind: "failed" });
    await expect.element(alert).toBeInTheDocument();
    await expect.element(updateButton).not.toBeInTheDocument();
  });

  it("送り直したら、消す", async () => {
    await render(LoginForm);
    await logIn({ kind: "outdated" });
    await expect.element(updateButton).toBeVisible();
    holdLogin();
    await userEvent.click(loginButton);
    await expect.element(updateButton).not.toBeInTheDocument();
  });
});

it("合言葉が空のまま押しても、送らない(送るとサーバーは形の誤りとして断り、「通信の状態を確認し」と、的外れな文言になるため)", async () => {
  await render(LoginForm);
  await userEvent.click(loginButton);
  expect(session.login).not.toHaveBeenCalled();
});

it("送り直したら、前の結果の文言を消す", async () => {
  await render(LoginForm);
  await logIn({ kind: "invalid" });
  await expect.element(alert).toBeInTheDocument();
  // 返事は返さない。返事の前に消えていることを確かめるため(返事の後なら、新しい結果の文言に変わるだけでも消える)
  holdLogin();
  await userEvent.click(loginButton);
  await expect.element(alert).not.toBeInTheDocument();
});

it("送っている間は、ボタンを押せず、返事が来たら、また押せる", async () => {
  await render(LoginForm);
  const answer = holdLogin();
  await userEvent.fill(passphrase, TYPED);
  await userEvent.click(loginButton);
  await expect.element(loginButton).toBeDisabled();
  answer({ kind: "invalid" });
  await expect.element(loginButton).toBeEnabled();
});
