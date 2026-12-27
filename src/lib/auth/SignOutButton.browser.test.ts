import { beforeEach, describe, expect, it, vi } from "vitest";
import { type Locator, page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { keepUnsent, signOut, type SignOutResult, type Unsent } from "./sign-out";
import SignOutButton from "./SignOutButton.svelte";
import { quietPeriod } from "../../test/wait";
import { spinner } from "../../test/placement";
import { leadingWarning } from "../../test/warning";
import { allowFocusLoss } from "../../test/focus-guard";
import { emulateTouchScreen, touchSize } from "../../test/touch";

// サインアウトの行き先。サーバとのやり取り・端末のデータを消すことは、signOut のテストで確かめている
vi.mock("./sign-out", () => ({ signOut: vi.fn(), keepUnsent: vi.fn() }));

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
  return { kind: "unsent", count: 0, images: false, drafts: 0, ids: new Set(["a"]), ...left };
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
    expect(signOut).toHaveBeenCalledExactlyOnceWith({});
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
      "未送信のメモが2件あります。サインアウトすると削除され、元に戻せません。",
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
      "メモと書きかけがあれば、どちらも伝える",
      { count: 2, drafts: 1 },
      "未送信のメモが2件、書きかけのメモが1件あります。サインアウトすると削除され、元に戻せません。",
    ],
    [
      "画像と書きかけがあれば、どちらも伝える",
      { images: true, drafts: 1 },
      "未送信の画像と、書きかけのメモが1件あります。サインアウトすると削除され、元に戻せません。",
    ],
  ])("%s", async (_, left, message) => {
    vi.mocked(signOut).mockResolvedValueOnce(unsentOf(left));
    await render(SignOutButton);
    await confirmSignOut();
    await expect.element(page.getByRole("dialog", { name: message })).toBeVisible();
  });

  it.each([
    ["サーバに伝える前", undefined],
    ["サーバでサインアウトが済んだ後", { signIns: 0 }],
  ])(
    "もう一度確かめ、進めたら、確かめたもの(%s)を渡して、削除してサインアウトする",
    async (_, signedOutOnServer) => {
      const unsent = unsentOf({ count: 2, ids: new Set(["a", "b"]), signedOutOnServer });
      vi.mocked(signOut).mockResolvedValueOnce(unsent);
      await render(SignOutButton);
      await confirmSignOut();
      await unsentDialog.getByRole("button", { name: "削除してサインアウト" }).click();
      expect(vi.mocked(signOut).mock.calls).toEqual([[{}], [{ confirmed: unsent }]]);
    },
  );

  it("やめたら、サインアウトしない", async () => {
    vi.mocked(signOut).mockResolvedValueOnce(unsentOf({ count: 1 }));
    await render(SignOutButton);
    await confirmSignOut();
    await unsentDialog.getByRole("button", { name: "キャンセル" }).click();
    expect(signOut).toHaveBeenCalledOnce();
    expect(keepUnsent).not.toHaveBeenCalled();
  });

  it("サーバでサインアウトが済んだ後に見つかったものなら、やめたときに、確かめたものを渡して残す(keepUnsent)", async () => {
    const unsent = unsentOf({ count: 1, signedOutOnServer: { signIns: 0 } });
    vi.mocked(signOut).mockResolvedValueOnce(unsent);
    await render(SignOutButton);
    await confirmSignOut();
    await unsentDialog.getByRole("button", { name: "キャンセル" }).click();
    expect(keepUnsent).toHaveBeenCalledExactlyOnceWith(unsent);
  });
});

// 401 でいつもの画面ごと隠れた(App.svelte)後に開くと、隠れた中の確かめの画面が、サインイン画面まで操作できなくするため
it("サインインが要るようになったら、メニューを開き直さず、確かめも知らせも出さない", async () => {
  // メニューを閉じて、選択を落とす(本物でも、いつもの画面ごと隠れて落ちる。戻すのは App.svelte)
  allowFocusLoss();
  const { promise, resolve } = Promise.withResolvers<SignOutResult>();
  vi.mocked(signOut).mockReturnValueOnce(promise);
  const menu = await renderInMenu();
  await confirmSignOut();
  // 閉じたメニューの中は、役割では探せないため、要素を直に見る
  const button = signOutButton.element();
  const region = alert.element();
  menu.hidePopover();
  resolve({ kind: "signInRequired" });
  await expect.poll(() => button.getAttribute("aria-busy")).toBe("false");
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
      "ほかのタブでサインインし直された",
      { kind: "signedInElsewhere" },
      "ほかのタブでサインインし直したため、サインアウトしませんでした。",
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

it("サインアウトの最中は、押せず、読み上げには待っていると伝える", async () => {
  const { promise, resolve } = Promise.withResolvers<SignOutResult>();
  vi.mocked(signOut).mockReturnValueOnce(promise);
  await render(SignOutButton);
  await confirmSignOut();
  await expect.element(signOutButton).toBeDisabled();
  await expect.element(signOutButton).toHaveAttribute("aria-busy", "true");
  resolve({ kind: "failed" });
  await expect.element(signOutButton).toBeEnabled();
  await expect.element(signOutButton).toHaveAttribute("aria-busy", "false");
});

it("サインアウトの最中は、回る印を出し(BusyLabel)、終わったら消す", async () => {
  const { promise, resolve } = Promise.withResolvers<SignOutResult>();
  vi.mocked(signOut).mockReturnValueOnce(promise);
  await render(SignOutButton);
  await confirmSignOut();
  await expect.element(signOutButton).toHaveAttribute("aria-busy", "true");
  expect(spinner(signOutButton.element())).not.toBeNull();
  await expect.element(signOutButton).toHaveAccessibleName("サインアウト");
  resolve({ kind: "failed" });
  await expect.element(signOutButton).toHaveAttribute("aria-busy", "false");
  expect(spinner(signOutButton.element())).toBeNull();
});

it("サインアウトの最中も、選択はボタンに残し、押しても確かめの画面を出さない(disabled にすると、選択がページへ外れ、キーボードで続けられないため)", async () => {
  vi.mocked(signOut).mockReturnValueOnce(new Promise(() => {}));
  await render(SignOutButton);
  await confirmSignOut();
  await expect.element(signOutButton).toBeDisabled();
  await quietPeriod();
  await expect.element(signOutButton).toHaveFocus();
  await signOutButton.click({ force: true });
  await expect.element(confirmDialog).not.toBeInTheDocument();
});

// 本物は設定のメニュー(popover)の中に置くため、描いた所をメニューにして開く
async function renderInMenu(): Promise<HTMLElement> {
  const { container } = await render(SignOutButton);
  container.popover = "auto";
  container.showPopover();
  return container;
}

describe("サインアウトを待つ間に、メニューが閉じられたとき", () => {
  it.each<[string, SignOutResult, () => Locator]>([
    ["送れていないものが残っていたら、確かめ", unsentOf({ count: 1 }), () => unsentDialog],
    ["できなかったら、その知らせ", { kind: "failed" }, () => alert],
  ])(
    "%sを、メニューを開き直して出す(閉じたメニューの中では見えないため)",
    async (_, result, shown) => {
      const { promise, resolve } = Promise.withResolvers<SignOutResult>();
      vi.mocked(signOut).mockReturnValueOnce(promise);
      const menu = await renderInMenu();
      await confirmSignOut();
      menu.hidePopover();
      resolve(result);
      await expect.element(shown()).toBeVisible();
      expect(menu.matches(":popover-open")).toBe(true);
    },
  );

  it("選択がページの頭に落ちていたら、できなかったときに、サインアウトを選ぶ(知らせのそばに選択を置く)", async () => {
    const { promise, resolve } = Promise.withResolvers<SignOutResult>();
    vi.mocked(signOut).mockReturnValueOnce(promise);
    const menu = await renderInMenu();
    await confirmSignOut();
    menu.hidePopover();
    (document.activeElement as HTMLElement).blur();
    expect(document.activeElement).toBe(document.body);
    resolve({ kind: "failed" });
    await expect.element(alert).toBeVisible();
    await expect.element(signOutButton).toHaveFocus();
  });
});

it("失敗の知らせの文字は14px(ほかの失敗の知らせとそろえる)", async () => {
  vi.mocked(signOut).mockResolvedValueOnce({ kind: "failed" });
  await render(SignOutButton);
  await confirmSignOut();
  await expect.element(alert).toBeVisible();
  expect(getComputedStyle(alert.element().firstElementChild!).fontSize).toBe("14px");
});
