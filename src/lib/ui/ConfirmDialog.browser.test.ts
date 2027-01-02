import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import ConfirmDialog from "./ConfirmDialog.svelte";
import { fakeSyncStatus, resetSyncStatus } from "../../test/fake-sync-status.svelte";
import { focusStandIn } from "../../test/stand-in";
import { setBrowserTextSize } from "../../test/text-size";
import { NARROWEST_WIDE, setViewport, WIDEST_NARROW } from "../../test/viewport";
import { animationsDone, quietPeriod } from "../../test/wait";
import { holdAnimations } from "../../test/chromium";
import { borderContrast } from "../../test/color";
import { emulateTouchScreen, touchSize } from "../../test/touch";

// 画面が古いか
vi.mock("../sync/sync-status.svelte", async () => ({
  syncStatus: (await import("../../test/fake-sync-status.svelte")).fakeSyncStatus,
}));

beforeEach(resetSyncStatus);

// 確かめの画面は、名前(読み上げで最初に読まれる言葉 = 確かめる文言)で探す
const dialog = page.getByRole("dialog", { name: "削除します。元に戻せません。" });
const confirmButton = dialog.getByRole("button", { name: "消す" });
const cancelButton = dialog.getByRole("button", { name: "キャンセル" });

const onconfirm = vi.fn();

// 開いたボタンの代わりを選んでから、描いて、開く
async function open(message = "削除します。元に戻せません。") {
  const opener = focusStandIn();
  const result = await render(ConfirmDialog, {
    message,
    confirmLabel: "消す",
    onconfirm,
  });
  result.component.open();
  return { ...result, opener };
}

it("開くまでは出さない", async () => {
  await render(ConfirmDialog, {
    message: "削除します。元に戻せません。",
    confirmLabel: "消す",
    onconfirm,
  });
  await expect.element(dialog).not.toBeInTheDocument();
});

it("開くと、文言を画面の名前にして出し、「キャンセル」を選んだ状態にする(うっかり進めないように)", async () => {
  await open();
  await expect.element(dialog).toBeVisible();
  await expect.element(cancelButton).toHaveFocus();
  expect(onconfirm).not.toHaveBeenCalled();
});

// 「キャンセル」の中は確かめの画面と同じ色のため、押せる所と分かるのは枠の線だけ
it.each(["light", "dark"])(
  "%s のテーマで、「キャンセル」の枠は、確かめの画面の背景との比が3以上",
  async (theme) => {
    document.documentElement.dataset.theme = theme;
    await open();
    await expect.element(cancelButton).toBeVisible();
    expect(await borderContrast(cancelButton.element())).toBeGreaterThanOrEqual(3);
  },
);

it("開いたときにブラウザが何も選ばなくても(Safari)、「キャンセル」を選ぶ", async () => {
  // Safari は、閉じている間 daisyUI のダイアログの形で隠れていた見た目のまま選ぶ先を探し、何も選ばない。
  // テストは Chromium で動かすため、開いた後に選択を外して、その動きをまねる
  const showModal = HTMLDialogElement.prototype.showModal;
  vi.spyOn(HTMLDialogElement.prototype, "showModal").mockImplementation(function (
    this: HTMLDialogElement,
  ) {
    showModal.call(this);
    (document.activeElement as HTMLElement | null)?.blur();
  });
  await open();
  await expect.element(cancelButton).toHaveFocus();
});

it("進めるボタンで、処理を1回呼んで閉じる", async () => {
  await open();
  await confirmButton.click();
  expect(onconfirm).toHaveBeenCalledOnce();
  await expect.element(dialog).not.toBeInTheDocument();
});

it.each([
  ["「キャンセル」", () => cancelButton.click()],
  ["Esc", () => userEvent.keyboard("{Escape}")],
  // 確かめの枠の外(画面の左上の端)を押す
  ["外側を押す", () => dialog.click({ position: { x: 5, y: 5 } })],
])("%sで、処理を呼ばずに閉じる", async (_, cancel) => {
  await open();
  await cancel();
  await expect.element(dialog).not.toBeInTheDocument();
  expect(onconfirm).not.toHaveBeenCalled();
});

describe("閉じて消えていく間", () => {
  // 開いて、閉じる。消える前に操作できるよう、動きをほぼ止めておく。beforeClose: 閉じる前にすること
  async function openAndClose(beforeClose?: (opener: HTMLElement) => void) {
    const { opener, component } = await open();
    const element = dialog.element();
    await animationsDone(element);
    await holdAnimations();
    beforeClose?.(opener);
    await userEvent.keyboard("{Escape}");
    return { opener, component, element };
  }

  it("見えていても、Tab で中のボタンを選ばない(消えたときに、選択がページの頭に落ちるため)", async () => {
    const { opener, element } = await openAndClose();
    expect(document.activeElement).toBe(opener);
    await userEvent.tab();
    expect(element.checkVisibility({ visibilityProperty: true })).toBe(true);
    expect(element.contains(document.activeElement)).toBe(false);
  });

  it("開いたボタンが隠れていて選択を戻せなければ、Tab で移っても、消えるまで選択を中に残す(消えたときに、AppShell.svelte が選び直せるように)", async () => {
    const { opener, element } = await openAndClose((button) => (button.hidden = true));
    await userEvent.tab();
    // 選べなくしていれば、選択が外れるまで待つ
    await quietPeriod();
    expect(element.contains(document.activeElement)).toBe(true);
    // 消えるときに、選択がページの頭に落ちないように
    opener.hidden = false;
    opener.focus();
  });

  it("開き直すと、「キャンセル」を選び、閉じると、開いたボタンに選択を戻す", async () => {
    const { opener, component } = await openAndClose();
    component.open();
    await expect.element(cancelButton).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(document.activeElement).toBe(opener);
  });
});

it("閉じたその場から、中のボタンを選べない(閉じた知らせより先に、待っていた Tab が届くことがあるため)", async () => {
  const { opener } = await open();
  const cancel = cancelButton.element() as HTMLElement;
  (dialog.element() as HTMLDialogElement).close();
  cancel.focus();
  expect(document.activeElement).toBe(opener);
});

it("外側を押して閉じるためのボタンは、読み上げにも出さない(キャンセル・Esc で閉じられるため)", async () => {
  await open();
  await expect.element(cancelButton).toBeVisible();
  await expect.element(dialog.getByRole("button", { name: "閉じる" })).not.toBeInTheDocument();
});

it("開いている間に文言が変わっても、開いたときの文言のままにし、次に開いたときに、変わった文言を出す", async () => {
  const { rerender, component } = await open();
  await rerender({ message: "別の文言" });
  await expect.element(dialog).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(dialog).not.toBeInTheDocument();
  component.open();
  await expect.element(page.getByRole("dialog", { name: "別の文言" })).toBeVisible();
});

it("区切りのない長い文言も折り返す(画面の幅からはみ出さない)", async () => {
  // 日本語はどこでも折り返せるため、区切りのない英字で確かめる
  const long = "a".repeat(200);
  await open(long);
  const text = page.getByText(long).element();
  expect(text.scrollWidth).toBeLessThanOrEqual(text.clientWidth);
});

// 文字の範囲の高さが1行分か(ボタンは文字より高いため、ボタンではなく文字で測る)
function textIsOneLine(button: Element): boolean {
  const text = document.createRange();
  text.selectNodeContents(button);
  const lineHeight = parseFloat(getComputedStyle(button).lineHeight);
  return text.getBoundingClientRect().height <= lineHeight + 1;
}

// 進めるボタンの名前が長い確かめの画面を、その幅で開き、2つのボタンと、それを並べる所を返す
async function openWithLongLabel(width: number) {
  await setViewport({ width, height: 640 });
  const { component } = await render(ConfirmDialog, {
    message: "未送信の変更が1件あります。サインアウトすると削除され、元に戻せません。",
    confirmLabel: "削除してサインアウト",
    onconfirm,
  });
  component.open();
  const confirm = page.getByRole("button", { name: "削除してサインアウト" });
  await expect.element(confirm).toBeVisible();
  // 開くときの動き(大きさが変わる)が終わってから測る
  await animationsDone(page.getByRole("dialog").element());
  return {
    cancel: page.getByRole("button", { name: "キャンセル" }).element(),
    confirm: confirm.element(),
    actions: confirm.element().parentElement!,
  };
}

// キャンセルを、進めるボタンの上に積んでいるか
function isStacked(cancel: Element, confirm: Element): boolean {
  return cancel.getBoundingClientRect().bottom <= confirm.getBoundingClientRect().top;
}

it("狭い画面(320px)で2つのボタンが1行に収まらなければ、どちらも幅いっぱいにして、キャンセルを上に積む。文字は折り返さない", async () => {
  const { cancel, confirm, actions } = await openWithLongLabel(320);
  expect(isStacked(cancel, confirm)).toBe(true);
  for (const button of [cancel, confirm]) {
    expect(button.getBoundingClientRect().width, button.textContent!).toBeCloseTo(
      actions.getBoundingClientRect().width,
    );
    expect(textIsOneLine(button), button.textContent!).toBe(true);
    expect(button.scrollWidth, button.textContent!).toBeLessThanOrEqual(button.clientWidth);
  }
});

it("文字を大きくして、積んでもボタンの文字が1行に収まらなければ、折り返して、文字をボタンの中に収める(縁にも付けない)", async () => {
  await setBrowserTextSize(32);
  const { cancel, confirm, actions } = await openWithLongLabel(320);
  expect(isStacked(cancel, confirm)).toBe(true);
  for (const button of [cancel, confirm]) {
    const text = document.createRange();
    text.selectNodeContents(button);
    const inner = text.getBoundingClientRect();
    const outer = button.getBoundingClientRect();
    expect(outer.width, button.textContent!).toBeCloseTo(actions.getBoundingClientRect().width);
    expect(inner.left, button.textContent!).toBeGreaterThanOrEqual(outer.left);
    expect(inner.right, button.textContent!).toBeLessThanOrEqual(outer.right);
    expect(inner.top - outer.top, button.textContent!).toBeGreaterThanOrEqual(8);
    expect(outer.bottom - inner.bottom, button.textContent!).toBeGreaterThanOrEqual(8);
  }
});

// 2つのボタンが同じ行に、文字を折り返さずに並んでいることを確かめ、行の左端・右端までの空きを返す
async function sideBySideSpace(width: number) {
  const { cancel, confirm, actions } = await openWithLongLabel(width);
  const [left, right, row] = [cancel, confirm, actions].map((e) => e.getBoundingClientRect());
  expect(left!.top).toBeCloseTo(right!.top);
  expect(left!.right).toBeLessThan(right!.left);
  for (const button of [cancel, confirm]) {
    expect(textIsOneLine(button), button.textContent!).toBe(true);
  }
  return { before: left!.left - row!.left, after: row!.right - right!.right };
}

it.each([414, WIDEST_NARROW.width])(
  "狭い画面(%ipx)で1行に収まれば、並べて幅を埋める",
  async (width) => {
    const { before, after } = await sideBySideSpace(width);
    expect(before).toBeCloseTo(0);
    expect(after).toBeCloseTo(0);
  },
);

it("広い画面では、幅を埋めず、右に寄せて並べる", async () => {
  const { before, after } = await sideBySideSpace(NARROWEST_WIDE.width);
  expect(before).toBeGreaterThan(100);
  expect(after).toBeCloseTo(0);
});

describe("2つのボタンの高さ", () => {
  const heights = async () => {
    await open();
    // 開くときの動き(大きさが変わる)が終わってから測る
    await animationsDone(dialog.element());
    return [cancelButton, confirmButton].map((b) => b.element().getBoundingClientRect().height);
  };

  it("指で触る端末(スマホ)では、指で押す高さにする", async () => {
    await emulateTouchScreen();
    expect(await heights()).toEqual([touchSize(), touchSize()]);
  });

  it("マウスが主の端末(PC)では、低いまま", async () => {
    for (const height of await heights()) expect(height).toBeLessThan(touchSize());
  });

  it("縦に積んでも、並べたときと変わらない", async () => {
    const { cancel, confirm } = await openWithLongLabel(414);
    expect(isStacked(cancel, confirm)).toBe(false);
    const sideBySide = [cancel, confirm].map((b) => (b as HTMLElement).offsetHeight);
    await setViewport({ width: 320, height: 640 });
    await expect.poll(() => isStacked(cancel, confirm)).toBe(true);
    expect([cancel, confirm].map((b) => (b as HTMLElement).offsetHeight)).toEqual(sideBySide);
  });
});

it("画面が古くなったら閉じ、開いたボタンを選び直す(開いた所ごと止まり、押せなくなるため)", async () => {
  const { opener } = await open();
  fakeSyncStatus.outdated = true;
  await expect.element(dialog).not.toBeInTheDocument();
  expect(document.activeElement).toBe(opener);
});

it("古いまま描いて開いても、出す(サインアウトの確かめは、止めない所から開くため)", async () => {
  fakeSyncStatus.outdated = true;
  await open();
  await expect.element(dialog).toBeVisible();
});
