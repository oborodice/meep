import { beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { APP_NAME } from "../app-name";
import { render } from "vitest-browser-svelte";
import { signOut, type SignOutResult, type Unsent } from "./sign-out";
import SignOutButton from "./SignOutButton.svelte";
import { quietPeriod } from "../../test/wait";
import { leadingWarning } from "../../test/warning";
import { allowFocusLoss } from "../../test/focus-guard";
import { emulateTouchScreen, touchSize } from "../../test/touch";

// サインアウトの行き先。サーバとのやり取り・端末のデータを消すことは、signOut のテストで確かめている
vi.mock("./sign-out", () => ({ signOut: vi.fn() }));

// 確かめの画面にも同じ名前のボタンがあるため、最初の1つ(サイドバーに置くボタン)を指す
const signOutButton = page.getByRole("button", { name: "サインアウト" }).first();
const confirmDialog = page.getByRole("dialog", { name: /^サインアウトします/ });
const unsentDialog = page.getByRole("dialog", { name: /^未送信の/ });
const alert = page.getByRole("alert");
// 画面が古いときの更新ボタン。知らせの文言の終わりに続けて置く
const updateButton = alert.getByRole("button", { name: "更新する" });

beforeEach(() => {
  vi.mocked(signOut).mockResolvedValue({ kind: "ok" });
});

// 残っているもの。省いた種類は、残っていない
function unsentOf(left: Partial<Unsent>): Unsent {
  return { kind: "unsent", count: 0, images: false, drafts: 0, ...left };
}

// ボタンを押し、確かめの画面で「サインアウト」を押す
async function confirmSignOut() {
  await signOutButton.click();
  await confirmDialog.getByRole("button", { name: "サインアウト" }).click();
}

describe("確かめ", () => {
  it("押すと、この端末のメモが消えることを伝えて確かめ、進めたらサインアウトする", async () => {
    await render(SignOutButton);
    await signOutButton.click();
    await expect
      .element(
        page.getByRole("dialog", {
          name: "サインアウトします。この端末に保存したメモは削除されます（サーバには残ります）。",
        }),
      )
      .toBeVisible();
    await confirmDialog.getByRole("button", { name: "サインアウト" }).click();
    expect(signOut).toHaveBeenCalledExactlyOnceWith({ discard: false });
  });

  it("キャンセルなら、サインアウトしない", async () => {
    await render(SignOutButton);
    await signOutButton.click();
    await confirmDialog.getByRole("button", { name: "キャンセル" }).click();
    expect(signOut).not.toHaveBeenCalled();
  });
});

describe("高さ", () => {
  const height = () => signOutButton.element().getBoundingClientRect().height;

  it("指で触る端末(スマホ)では、指で押す高さにする", async () => {
    await emulateTouchScreen();
    await render(SignOutButton);
    expect(height()).toBe(touchSize());
  });

  it("マウスが主の端末(PC)では、低いまま", async () => {
    await render(SignOutButton);
    expect(height()).toBeLessThan(touchSize());
  });
});

describe("送れていないものが残っているとき", () => {
  it.each<[string, Partial<Unsent>, string]>([
    [
      "メモ・カテゴリがあれば、数を伝える",
      { count: 2, images: true },
      "未送信の変更が2件あります。サインアウトすると削除され、元に戻せません。",
    ],
    [
      "画像だけなら、画像と伝える",
      { images: true },
      "未送信の画像があります。サインアウトすると削除され、元に戻せません。",
    ],
    [
      "書く欄の書きかけも、数を伝える",
      { drafts: 1 },
      "書きかけのメモが1件あります。サインアウトすると削除され、元に戻せません。",
    ],
    [
      "メモ・カテゴリと書きかけがあれば、どちらも伝える",
      { count: 2, drafts: 1 },
      "未送信の変更が2件、書きかけのメモが1件あります。サインアウトすると削除され、元に戻せません。",
    ],
    [
      "画像と書きかけがあれば、どちらも伝える",
      { images: true, drafts: 1 },
      "未送信の画像と、書きかけのメモが1件あります。サインアウトすると削除され、元に戻せません。",
    ],
    [
      "どちらの数も、桁区切りを付ける",
      { count: 1234, drafts: 5678 },
      "未送信の変更が1,234件、書きかけのメモが5,678件あります。サインアウトすると削除され、元に戻せません。",
    ],
  ])("%s", async (_, left, message) => {
    vi.mocked(signOut).mockResolvedValueOnce(unsentOf(left));
    await render(SignOutButton);
    await confirmSignOut();
    await expect.element(page.getByRole("dialog", { name: message })).toBeVisible();
  });

  it("もう一度確かめ、進めたら、消してよいと伝えて(discard)サインアウトする", async () => {
    vi.mocked(signOut).mockResolvedValueOnce(unsentOf({ count: 2 }));
    await render(SignOutButton);
    await confirmSignOut();
    await unsentDialog.getByRole("button", { name: "削除してサインアウト" }).click();
    expect(vi.mocked(signOut).mock.calls).toEqual([[{ discard: false }], [{ discard: true }]]);
  });

  it("やめたら、サインアウトせず、ボタンに戻る", async () => {
    vi.mocked(signOut).mockResolvedValueOnce(unsentOf({ count: 1 }));
    await render(SignOutButton);
    await confirmSignOut();
    await unsentDialog.getByRole("button", { name: "キャンセル" }).click();
    await expect.element(signOutButton).toHaveFocus();
    expect(signOut).toHaveBeenCalledOnce();
  });
});

// 401 でいつもの画面ごと隠れた(App.svelte)後に開くと、隠れた中の確かめの画面が、サインイン画面まで操作できなくするため
it.each<[string, SignOutResult]>([
  ["サインインが要るようになった", { kind: "signInRequired" }],
  ["サインアウトできた(読み込み直すのを待っている)", { kind: "ok" }],
])("%sら、メニューを開き直さず、確かめも知らせも出さない", async (_, result) => {
  // メニューを閉じて、選択を落とす(本物でも、いつもの画面ごと隠れて落ちる。戻すのは App.svelte)
  allowFocusLoss();
  const { promise, resolve } = Promise.withResolvers<SignOutResult>();
  vi.mocked(signOut).mockReturnValueOnce(promise);
  const menu = await renderInMenu();
  await confirmSignOut();
  // 閉じたメニューの中は、役割では探せないため、要素を直に見る
  const region = alert.element();
  menu.hidePopover();
  resolve(result);
  await quietPeriod();
  expect(menu.matches(":popover-open")).toBe(false);
  expect(menu.querySelector("dialog[open]")).toBeNull();
  expect(region).toBeEmptyDOMElement();
});

describe("サインアウトできなかったとき", () => {
  it.each<[string, SignOutResult, string]>([
    [
      "画面が古い",
      { kind: "outdated" },
      // 文言の終わりに、更新ボタン(「更新する」)が続く
      "サインアウトできませんでした。更新してから、再度試してください。更新する",
    ],
    [
      "通信できない等",
      { kind: "failed" },
      "サインアウトできませんでした。通信の状態を確認し、再度試してください。",
    ],
    [
      "ほかのタブが応えない",
      { kind: "otherTab" },
      `サインアウトできませんでした。ほかのタブで開いている${APP_NAME}を閉じるか、しばらく待ってから、再度試してください。`,
    ],
  ])("%sときは、文の前に注意の印を付けて、そう伝える", async (_, result, message) => {
    vi.mocked(signOut).mockResolvedValueOnce(result);
    await render(SignOutButton);
    await confirmSignOut();
    await expect.element(alert).toHaveTextContent(message);
    expect(leadingWarning(alert.element().firstElementChild!)).not.toBeNull();
  });

  it("画面が古いときは、更新ボタンを出す", async () => {
    vi.mocked(signOut).mockResolvedValueOnce({ kind: "outdated" });
    await render(SignOutButton);
    await confirmSignOut();
    await expect.element(updateButton).toBeVisible();
  });

  it("ほかの失敗では、更新ボタンを出さない", async () => {
    vi.mocked(signOut).mockResolvedValueOnce({ kind: "failed" });
    await render(SignOutButton);
    await confirmSignOut();
    await expect.element(alert).toBeVisible();
    await expect.element(updateButton).not.toBeInTheDocument();
  });

  it("もう一度試すと、前の更新ボタンを消す", async () => {
    vi.mocked(signOut).mockResolvedValueOnce({ kind: "outdated" });
    await render(SignOutButton);
    await confirmSignOut();
    await expect.element(updateButton).toBeVisible();

    const { promise } = Promise.withResolvers<SignOutResult>();
    vi.mocked(signOut).mockReturnValueOnce(promise);
    await confirmSignOut();
    await expect.element(updateButton).not.toBeInTheDocument();
  });

  it("もう一度試すと、前の知らせを消す", async () => {
    vi.mocked(signOut).mockResolvedValueOnce({ kind: "failed" });
    await render(SignOutButton);
    await confirmSignOut();
    await expect.element(alert).toBeVisible();

    const { promise } = Promise.withResolvers<SignOutResult>();
    vi.mocked(signOut).mockReturnValueOnce(promise);
    await confirmSignOut();
    await expect.element(alert).toBeEmptyDOMElement();
  });

  it("知らせの読み上げの囲みは、失敗する前から置き、中身だけを出す(囲みごと出すと、読まれないことがあるため)", async () => {
    vi.mocked(signOut).mockResolvedValueOnce({ kind: "failed" });
    await render(SignOutButton);
    await expect.element(alert).toBeEmptyDOMElement();
    const region = alert.element();
    await confirmSignOut();
    await expect.element(alert).not.toBeEmptyDOMElement();
    expect(alert.element()).toBe(region);
  });
});

// 本物は設定のメニュー(popover)の中に置くため、描いた所をメニューにして開く
async function renderInMenu(): Promise<HTMLElement> {
  const { container } = await render(SignOutButton);
  container.popover = "auto";
  container.showPopover();
  return container;
}

it("失敗の知らせの文字は14px(ほかの失敗の知らせとそろえる)", async () => {
  vi.mocked(signOut).mockResolvedValueOnce({ kind: "failed" });
  await render(SignOutButton);
  await confirmSignOut();
  await expect.element(alert).toBeVisible();
  expect(getComputedStyle(alert.element().firstElementChild!).fontSize).toBe("14px");
});
