import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { resumeSync } from "../sync/sync";
import SignInForm from "./SignInForm.svelte";
import { type SignInResult, session } from "./session.svelte";

// サインインと同期の再開の行き先。サーバーとのやり取りは、session と sync のテストで確かめている
vi.mock("./session.svelte", () => ({ session: { signIn: vi.fn() } }));
vi.mock("../sync/sync", () => ({ resumeSync: vi.fn() }));

const passphrase = page.getByLabelText("パスフレーズ");
const signInButton = page.getByRole("button", { name: "サインイン" });
const alert = page.getByRole("alert");
// 入れるパスフレーズ
const TYPED = "パスフレーズです";

// パスフレーズを入れてサインインする。サーバーの返事は result
async function signIn(result: SignInResult) {
  vi.mocked(session.signIn).mockResolvedValue(result);
  await userEvent.fill(passphrase, TYPED);
  await userEvent.click(signInButton);
}

// サインインの返事を止めておく。返す関数を返す
function holdSignIn(): (result: SignInResult) => void {
  const { promise, resolve } = Promise.withResolvers<SignInResult>();
  vi.mocked(session.signIn).mockReturnValue(promise);
  return resolve;
}

it("見出しに、アプリの名前(設定の名前。テストでは Test App)を出す", async () => {
  await render(SignInForm);
  await expect.element(page.getByRole("heading", { level: 1 })).toHaveTextContent("Test App");
});

it("見出しは18pxで太め(前の枠の見出しと同じ)", async () => {
  await render(SignInForm);
  const style = getComputedStyle(page.getByRole("heading", { level: 1 }).element());
  expect(style.fontSize).toBe("18px");
  expect(Number(style.fontWeight)).toBeGreaterThanOrEqual(600);
});

it("枠(カード)では囲まない(画面にほかに何もなく、枠で囲んだものはメモ1枚の印でもあるため)", async () => {
  await render(SignInForm);
  const form = passphrase.element().closest("form")!;
  const style = getComputedStyle(form);
  expect(style.borderTopWidth).toBe("0px");
  expect(style.paddingTop).toBe("0px");
  // 欄とボタンは、フォームの幅いっぱい(置く側が決めた幅)に広げる
  expect(passphrase.element().getBoundingClientRect().width).toBe(
    form.getBoundingClientRect().width,
  );
  expect(signInButton.element().getBoundingClientRect().width).toBe(
    form.getBoundingClientRect().width,
  );
});

describe("サインインの結果", () => {
  it("通ったら、パスフレーズの欄を空にし、同期を再開する", async () => {
    await render(SignInForm);
    await signIn({ kind: "ok" });
    expect(session.signIn).toHaveBeenCalledExactlyOnceWith(TYPED);
    await expect.element(passphrase).toHaveValue("");
    expect(resumeSync).toHaveBeenCalledOnce();
    await expect.element(alert).not.toBeInTheDocument();
  });

  it.each<[string, SignInResult, string]>([
    ["パスフレーズが違う", { kind: "invalid" }, "パスフレーズが違います。"],
    [
      "失敗が続いた(あと何分待つかを出す)",
      { kind: "locked", minutes: 15 },
      "失敗が続いたため、しばらくサインインできません。15分ほど待ってから、再度試してください。",
    ],
    // 文言の終わりに、更新ボタン(「更新する」)が続く
    ["画面が古い", { kind: "outdated" }, "新しいバージョンがあります。更新する"],
    [
      "通信できない等",
      { kind: "failed" },
      "サインインできませんでした。通信の状態を確認し、再度試してください。",
    ],
  ])("%sときは、そう伝え、打ち直せるようパスフレーズを残す", async (_, result, message) => {
    await render(SignInForm);
    await signIn(result);
    await expect.element(alert).toHaveTextContent(message);
    await expect.element(passphrase).toHaveValue(TYPED);
    expect(resumeSync).not.toHaveBeenCalled();
  });
});

describe("更新ボタン", () => {
  // 文言の終わりに続けて置く
  const updateButton = alert.getByRole("button", { name: "更新する" });

  it("画面が古いときは、出す", async () => {
    await render(SignInForm);
    await signIn({ kind: "outdated" });
    await expect.element(updateButton).toBeVisible();
  });

  it("ほかの失敗では、出さない", async () => {
    await render(SignInForm);
    await signIn({ kind: "failed" });
    await expect.element(alert).toBeInTheDocument();
    await expect.element(updateButton).not.toBeInTheDocument();
  });

  it("送り直したら、消す", async () => {
    await render(SignInForm);
    await signIn({ kind: "outdated" });
    await expect.element(updateButton).toBeVisible();
    holdSignIn();
    await userEvent.click(signInButton);
    await expect.element(updateButton).not.toBeInTheDocument();
  });
});

it("パスフレーズが空のまま押しても、送らない(送るとサーバーは形の誤りとして断り、「通信の状態を確認し」と、的外れな文言になるため)", async () => {
  await render(SignInForm);
  await userEvent.click(signInButton);
  expect(session.signIn).not.toHaveBeenCalled();
});

it("送り直したら、前の結果の文言を消す", async () => {
  await render(SignInForm);
  await signIn({ kind: "invalid" });
  await expect.element(alert).toBeInTheDocument();
  // 返事は返さない。返事の前に消えていることを確かめるため(返事の後なら、新しい結果の文言に変わるだけでも消える)
  holdSignIn();
  await userEvent.click(signInButton);
  await expect.element(alert).not.toBeInTheDocument();
});

it("送っている間は、ボタンを押せず、返事が来たら、また押せる", async () => {
  await render(SignInForm);
  const answer = holdSignIn();
  await userEvent.fill(passphrase, TYPED);
  await userEvent.click(signInButton);
  await expect.element(signInButton).toBeDisabled();
  answer({ kind: "invalid" });
  await expect.element(signInButton).toBeEnabled();
});
