import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import ConfirmDialog, { REREAD_MS } from "./ConfirmDialog.svelte";
import { fakeSyncStatus, resetSyncStatus } from "../../test/fake-sync-status.svelte";
import { focusStandIn } from "../../test/stand-in";
import { setBrowserTextSize } from "../../test/text-size";
import { setViewport } from "../../test/viewport";
import { isVisuallyHidden } from "../../test/visually-hidden";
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
const named = (name: string) => page.getByRole("dialog", { name });
const dialog = named("削除します。元に戻せません。");
const confirmButton = dialog.getByRole("button", { name: "消す" });
const cancelButton = dialog.getByRole("button", { name: "キャンセル" });

const onconfirm = vi.fn();
const oncancel = vi.fn();

// 開いたボタンの代わりを選んでから、描いて、開く
async function open(message = "削除します。元に戻せません。") {
  const opener = focusStandIn();
  const result = await render(ConfirmDialog, {
    message,
    confirmLabel: "消す",
    onconfirm,
    oncancel,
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
  expect(oncancel).not.toHaveBeenCalled();
});

it.each([
  ["「キャンセル」", () => cancelButton.click()],
  ["Esc", () => userEvent.keyboard("{Escape}")],
  // 確かめの枠の外(画面の左上の端)を押す
  ["外側を押す", () => dialog.click({ position: { x: 5, y: 5 } })],
])("%sで、処理を呼ばずに閉じ、やめたときの処理を呼ぶ", async (_, cancel) => {
  await open();
  await cancel();
  await expect.element(dialog).not.toBeInTheDocument();
  expect(onconfirm).not.toHaveBeenCalled();
  expect(oncancel).toHaveBeenCalledOnce();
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

it("文言が変わったら、出している文言も変える", async () => {
  const { rerender } = await open();
  await rerender({ message: "別の文言" });
  await expect.element(page.getByRole("dialog", { name: "別の文言" })).toBeVisible();
});

describe("開いている間に文言が変わったとき", () => {
  const announced = named("別の文言").getByRole("status");
  const confirmChanged = named("別の文言").getByRole("button", { name: "消す" });

  it("変わった文言を、確かめの画面の中の囲みで読み上げに伝える。開いたときの文言は、画面の名前として読まれるため、伝えない", async () => {
    const { rerender } = await open();
    await expect.element(dialog).toBeVisible();
    expect(dialog.getByRole("status").element().textContent).toBe("");
    await rerender({ message: "別の文言" });
    await expect.element(announced).toHaveTextContent("別の文言");
    expect(isVisuallyHidden(announced.element())).toBe(true);
  });

  it("進めるボタンは、変わる前の文言を読んで押した手で進まないよう、少しの間、選んだまま押せなくする", async () => {
    const { rerender } = await open();
    confirmButton.element().focus();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    onTestFinished(() => void vi.useRealTimers());
    const button = confirmButton.element() as HTMLElement;
    await rerender({ message: "別の文言" });
    vi.advanceTimersByTime(REREAD_MS - 1);
    flushSync();
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(button);
    button.click();
    expect(onconfirm).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    flushSync();
    expect(button.getAttribute("aria-disabled")).toBe("false");
    button.click();
    expect(onconfirm).toHaveBeenCalledOnce();
  });

  it("続けて変わったら、最後に変わったときから数え直す", async () => {
    const { rerender } = await open();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    onTestFinished(() => void vi.useRealTimers());
    const button = confirmButton.element() as HTMLElement;
    await rerender({ message: "途中の文言" });
    vi.advanceTimersByTime(REREAD_MS - 1);
    await rerender({ message: "別の文言" });
    vi.advanceTimersByTime(REREAD_MS - 1);
    button.click();
    expect(onconfirm).not.toHaveBeenCalled();
  });

  it("その後、文言の元になる値が変わっても文言が同じなら、読み上げも押せない間も途中で終えない", async () => {
    const { component } = await render(ConfirmDialog, {
      // 使う側の式のとおり、文言に出ない値も読む
      get message() {
        void fakeSyncStatus.pending;
        return fakeSyncStatus.online ? "削除します。元に戻せません。" : "別の文言";
      },
      confirmLabel: "消す",
      onconfirm,
    });
    component.open();
    await expect.element(dialog).toBeVisible();
    fakeSyncStatus.online = false;
    flushSync();
    fakeSyncStatus.pending++;
    flushSync();
    expect(announced.element().textContent).toBe("別の文言");
    expect(confirmChanged.element().getAttribute("aria-disabled")).toBe("true");
  });

  it("「キャンセル」は、すぐ押せる", async () => {
    const { rerender } = await open();
    await rerender({ message: "別の文言" });
    await named("別の文言").getByRole("button", { name: "キャンセル" }).click();
    expect(oncancel).toHaveBeenCalledOnce();
  });

  it("閉じて開き直したら、その文言を初めから読むため、すぐ押せて、読み上げにも重ねて伝えない", async () => {
    const { rerender, component } = await open();
    await rerender({ message: "別の文言" });
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    component.open();
    await expect.element(confirmChanged).toBeVisible();
    // 待たずに見る(待つと、時間がたって消えた・押せるようになったのと見分けられないため)
    expect(announced.element().textContent).toBe("");
    expect(confirmChanged.element().getAttribute("aria-disabled")).toBe("false");
  });
});

it("閉じている間に文言が変わったら、次に開いたとき、初めからその文言を出す", async () => {
  const { rerender, component } = await open();
  await userEvent.keyboard("{Escape}");
  await expect.element(dialog).not.toBeInTheDocument();
  await rerender({ message: "別の文言" });
  component.open();
  await expect.element(named("別の文言")).toBeVisible();
  // 待たずに見る(待つと、時間がたって消えたのと見分けられないため)
  expect(named("別の文言").getByRole("status").element().textContent).toBe("");
});

it("進めたことで文言が変わっても、閉じて消えていく間の文言は変えない", async () => {
  const { rerender } = await open();
  const text = page.getByText("削除します。元に戻せません。").element();
  onconfirm.mockImplementationOnce(() => void rerender({ message: "別の文言" }));
  await confirmButton.click();
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  expect(text.textContent).toBe("削除します。元に戻せません。");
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

// 確かめの画面を、その幅で開き、2つのボタンを返す(既定は、進めるボタンの名前が長いもの)
async function openWithLongLabel(width: number, confirmLabel = "削除してサインアウト") {
  await setViewport({ width, height: 640 });
  const result = await render(ConfirmDialog, {
    message: "未送信のメモが1件あります。サインアウトすると削除され、元に戻せません。",
    confirmLabel,
    onconfirm,
  });
  result.component.open();
  const confirm = page.getByRole("button", { name: confirmLabel });
  await expect.element(confirm).toBeVisible();
  return {
    cancel: page.getByRole("button", { name: "キャンセル" }).element(),
    confirm: confirm.element(),
    rerender: result.rerender,
  };
}

// キャンセルを、進めるボタンの上に積んでいるか
function isStacked(cancel: Element, confirm: Element): boolean {
  return cancel.getBoundingClientRect().bottom <= confirm.getBoundingClientRect().top;
}

it("開いている間に画面の幅が変わったら、測り直して、積む・1行に戻す", async () => {
  const { cancel, confirm } = await openWithLongLabel(414);
  await expect.poll(() => isStacked(cancel, confirm)).toBe(false);
  await setViewport({ width: 320, height: 640 });
  await expect.poll(() => isStacked(cancel, confirm)).toBe(true);
  await setViewport({ width: 414, height: 640 });
  await expect.poll(() => isStacked(cancel, confirm)).toBe(false);
});

it("開いている間に進めるボタンの名前が変わり、1行に収まらなくなったら、積む", async () => {
  const { cancel, confirm, rerender } = await openWithLongLabel(320, "消す");
  await expect.poll(() => isStacked(cancel, confirm)).toBe(false);
  // 開いた後の、幅を測り直す知らせ(ResizeObserver の初めの1回)が済むのを待つ。名前を変えたときに、その知らせで測り直されないように
  await quietPeriod();
  await rerender({ confirmLabel: "削除してサインアウト" });
  await expect.poll(() => isStacked(cancel, confirm)).toBe(true);
});

it("狭い画面(320px)で2つのボタンが1行に収まらなければ、どちらも幅いっぱいにして、キャンセルを上に積む。文字は折り返さない", async () => {
  const { cancel, confirm } = await openWithLongLabel(320);
  const actions = confirm.parentElement!.getBoundingClientRect();
  await expect.poll(() => cancel.getBoundingClientRect().width).toBe(actions.width);
  expect(confirm.getBoundingClientRect().width).toBe(actions.width);
  expect(cancel.getBoundingClientRect().bottom).toBeLessThanOrEqual(
    confirm.getBoundingClientRect().top,
  );
  for (const button of [cancel, confirm]) {
    expect(textIsOneLine(button), button.textContent!).toBe(true);
    expect(button.scrollWidth, button.textContent!).toBeLessThanOrEqual(button.clientWidth);
  }
});

it("文字を大きくして、積んでもボタンの文字が1行に収まらなければ、折り返して、文字をボタンの中に収める(縁にも付けない)", async () => {
  await setBrowserTextSize(32);
  const { cancel, confirm } = await openWithLongLabel(320);
  await expect.poll(() => isStacked(cancel, confirm)).toBe(true);
  // 積んだ後の、幅を測り直す知らせで、1行に戻らないことも見る
  await quietPeriod();
  expect(isStacked(cancel, confirm)).toBe(true);
  for (const button of [cancel, confirm]) {
    const text = document.createRange();
    text.selectNodeContents(button);
    const inner = text.getBoundingClientRect();
    const outer = button.getBoundingClientRect();
    expect(inner.left, button.textContent!).toBeGreaterThanOrEqual(outer.left);
    expect(inner.right, button.textContent!).toBeLessThanOrEqual(outer.right);
    expect(inner.top - outer.top, button.textContent!).toBeGreaterThanOrEqual(8);
    expect(outer.bottom - inner.bottom, button.textContent!).toBeGreaterThanOrEqual(8);
  }
});

it("1行に収まる幅では、積まずに1行に並べる(幅いっぱいにしない)", async () => {
  const { cancel, confirm } = await openWithLongLabel(414);
  const actions = confirm.parentElement!.getBoundingClientRect();
  await expect
    .poll(() => cancel.getBoundingClientRect().top)
    .toBe(confirm.getBoundingClientRect().top);
  expect(cancel.getBoundingClientRect().right).toBeLessThan(confirm.getBoundingClientRect().left);
  expect(cancel.getBoundingClientRect().width + confirm.getBoundingClientRect().width).toBeLessThan(
    actions.width,
  );
  for (const button of [cancel, confirm]) expect(textIsOneLine(button)).toBe(true);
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
    await expect.poll(() => isStacked(cancel, confirm)).toBe(false);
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
