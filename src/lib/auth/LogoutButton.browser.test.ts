import { beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { logout, type LogoutResult } from "./logout";
import LogoutButton from "./LogoutButton.svelte";

// ログアウトの行き先。サーバーとのやり取り・端末のデータを消すことは、logout のテストで確かめている
vi.mock("./logout", () => ({ logout: vi.fn() }));

// 確かめの画面にも同じ名前のボタンがあるため、最初の1つ(サイドバーに置くボタン)を指す
const logoutButton = page.getByRole("button", { name: "ログアウト" }).first();
const confirmDialog = page.getByRole("dialog", { name: /^ログアウトします/ });
const unsentDialog = page.getByRole("dialog", { name: /^未送信の/ });
const alert = page.getByRole("alert");
// 画面が古いときの更新ボタン。知らせの文言の終わりに続けて置く
const updateButton = alert.getByRole("button", { name: "更新する" });

beforeEach(() => {
  vi.mocked(logout).mockResolvedValue({ kind: "ok" });
});

// ボタンを押し、確かめの画面で「ログアウト」を押す
async function confirmLogout() {
  await logoutButton.click();
  await confirmDialog.getByRole("button", { name: "ログアウト" }).click();
}

describe("確かめ", () => {
  it("押すと、この端末のメモが消えることを伝えて確かめ、進めたらログアウトする", async () => {
    await render(LogoutButton);
    await logoutButton.click();
    await expect
      .element(
        page.getByRole("dialog", {
          name: "ログアウトします。この端末に保存したメモは削除されます（サーバーには残ります）。",
        }),
      )
      .toBeVisible();
    await confirmDialog.getByRole("button", { name: "ログアウト" }).click();
    expect(logout).toHaveBeenCalledExactlyOnceWith({ discardUnsent: false });
  });

  it("キャンセルなら、ログアウトしない", async () => {
    await render(LogoutButton);
    await logoutButton.click();
    await confirmDialog.getByRole("button", { name: "キャンセル" }).click();
    expect(logout).not.toHaveBeenCalled();
  });
});

describe("送れていないものが残っているとき", () => {
  it.each<[string, number, string]>([
    [
      "メモ・カテゴリがあれば、数を伝える",
      2,
      "未送信のメモが2件あります。ログアウトすると削除され、元に戻せません。",
    ],
    [
      "画像だけなら、画像と伝える",
      0,
      "未送信の画像があります。ログアウトすると削除され、元に戻せません。",
    ],
  ])("%s", async (_, count, message) => {
    vi.mocked(logout).mockResolvedValueOnce({ kind: "unsent", count });
    await render(LogoutButton);
    await confirmLogout();
    await expect.element(page.getByRole("dialog", { name: message })).toBeVisible();
  });

  it("もう一度確かめ、進めたら、削除してログアウトする", async () => {
    vi.mocked(logout).mockResolvedValueOnce({ kind: "unsent", count: 1 });
    await render(LogoutButton);
    await confirmLogout();
    await unsentDialog.getByRole("button", { name: "削除してログアウト" }).click();
    expect(vi.mocked(logout).mock.calls).toEqual([
      [{ discardUnsent: false }],
      [{ discardUnsent: true }],
    ]);
  });

  it("やめたら、ログアウトしない", async () => {
    vi.mocked(logout).mockResolvedValueOnce({ kind: "unsent", count: 1 });
    await render(LogoutButton);
    await confirmLogout();
    await unsentDialog.getByRole("button", { name: "キャンセル" }).click();
    expect(logout).toHaveBeenCalledOnce();
  });
});

describe("ログアウトできなかったとき", () => {
  it.each<[string, LogoutResult, string]>([
    [
      "画面が古い",
      { kind: "outdated" },
      // 文言の終わりに、更新ボタン(「更新する」)が続く
      "ログアウトできませんでした。更新してから、再度試してください。更新する",
    ],
    [
      "通信できない等",
      { kind: "failed" },
      "ログアウトできませんでした。通信の状態を確認し、再度試してください。",
    ],
  ])("%sときは、そう伝える", async (_, result, message) => {
    vi.mocked(logout).mockResolvedValueOnce(result);
    await render(LogoutButton);
    await confirmLogout();
    await expect.element(alert).toHaveTextContent(message);
  });

  it("画面が古いときは、更新ボタンを出す", async () => {
    vi.mocked(logout).mockResolvedValueOnce({ kind: "outdated" });
    await render(LogoutButton);
    await confirmLogout();
    await expect.element(updateButton).toBeVisible();
  });

  it("ほかの失敗では、更新ボタンを出さない", async () => {
    vi.mocked(logout).mockResolvedValueOnce({ kind: "failed" });
    await render(LogoutButton);
    await confirmLogout();
    await expect.element(alert).toBeVisible();
    await expect.element(updateButton).not.toBeInTheDocument();
  });

  it("もう一度試すと、前の更新ボタンを消す", async () => {
    vi.mocked(logout).mockResolvedValueOnce({ kind: "outdated" });
    await render(LogoutButton);
    await confirmLogout();
    await expect.element(updateButton).toBeVisible();

    const { promise } = Promise.withResolvers<LogoutResult>();
    vi.mocked(logout).mockReturnValueOnce(promise);
    await confirmLogout();
    await expect.element(updateButton).not.toBeInTheDocument();
  });

  it("もう一度試すと、前の知らせを消す", async () => {
    vi.mocked(logout).mockResolvedValueOnce({ kind: "failed" });
    await render(LogoutButton);
    await confirmLogout();
    await expect.element(alert).toBeVisible();

    const { promise } = Promise.withResolvers<LogoutResult>();
    vi.mocked(logout).mockReturnValueOnce(promise);
    await confirmLogout();
    await expect.element(alert).not.toBeInTheDocument();
  });
});

it("ログアウトの最中は、押せない", async () => {
  const { promise, resolve } = Promise.withResolvers<LogoutResult>();
  vi.mocked(logout).mockReturnValueOnce(promise);
  await render(LogoutButton);
  await confirmLogout();
  await expect.element(logoutButton).toBeDisabled();
  resolve({ kind: "failed" });
  await expect.element(logoutButton).toBeEnabled();
});
