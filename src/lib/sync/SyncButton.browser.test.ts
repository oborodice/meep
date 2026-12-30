import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { emulateMedia } from "../../test/chromium";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { flushSync, tick } from "svelte";
import { useFakeTimeouts } from "#shared/test/fake-timeouts";
import { fakeMemos, resetMemos } from "../../test/fake-memos.svelte";
import { fakeSession, resetSession } from "../../test/fake-session.svelte";
import Announcer, { announce } from "../ui/Announcer.svelte";
import { RECEIVING_DELAY_MS } from "./first-receipt.svelte";
import { syncNow } from "./sync";
import SyncButton from "./SyncButton.svelte";
import SyncStatus from "./SyncStatus.svelte";
import { syncStatus, type SyncOutcome } from "./sync-status.svelte";
import { NOTICE_SHOWN_MS } from "../shown-for.svelte";
import { openDialog } from "../../test/open-dialog";
import { quietPeriod } from "../../test/wait";
import { placement, spinner } from "../../test/placement";
import { isVisuallyHidden } from "../../test/visually-hidden";
import { cssColor } from "../../test/color";

// 送る・受け取る処理を置き換え、押したときに呼ぶかを見る。結果は、本物の同期の状態を通して、同期の知らせに出たかで見る
vi.mock("./sync", () => ({ syncNow: vi.fn() }));
// 受け取り終えたかを、テストが決めるため
vi.mock("../memos/memos.svelte", async () => ({
  memos: (await import("../../test/fake-memos.svelte")).fakeMemos,
}));
vi.mock("../auth/session.svelte", async () => ({
  session: (await import("../../test/fake-session.svelte")).fakeSession,
}));

// 本物の同期の状態は、テストをまたいで残るため、出した結果を消しておく
afterEach(() => {
  syncStatus.clearResult();
  syncStatus.setReceiving(false);
  syncStatus.setReceiveFailing(false);
  syncStatus.setWaitingLong(false);
  syncStatus.setWritesFailing(false);
  resetMemos();
  flushSync();
});

const button = page.getByRole("button", { name: "同期" });
// 同期ボタンを押した結果の知らせ(控えめな囲みの中)
const result = page.getByRole("status");

const FAILED = "同期できませんでした。自動で再度同期します。";

// 結果がないこと。結果はしばらくすると消える(NOTICE_SHOWN_MS)ため、消える前に確かめる
async function expectNoResult() {
  await expect.element(result, { timeout: NOTICE_SHOWN_MS / 2 }).toBeEmptyDOMElement();
}

// 終わるまで待たせる同期。返した finish で、結果を決めて終わらせる
function pendingSync() {
  let finish!: (outcome: SyncOutcome) => void;
  vi.mocked(syncNow).mockImplementation(() => new Promise((resolve) => (finish = resolve)));
  // mockImplementation は次のテストに残るため、戻す
  onTestFinished(() => {
    vi.mocked(syncNow).mockReset();
  });
  return (outcome: SyncOutcome) => finish(outcome);
}

it.each<[string, SyncOutcome, string]>([
  ["できた", "done", "同期しました。"],
  ["送れなくてできなかった", "notSent", FAILED],
  ["受け取れなくてできなかった", "notReceived", FAILED],
])("押したら同期し、終わったら%sことを結果に出す", async (_, outcome, message) => {
  const finish = pendingSync();
  await render(SyncButton);
  await render(SyncStatus);
  await button.click();
  expect(syncNow).toHaveBeenCalledOnce();
  await expectNoResult();
  finish(outcome);
  await expect.element(result).toHaveTextContent(message);
});

it("結果を出している間にもう一度押したら、同期している間は消し、終わったら出し直す(同じ文言のままでは読み上げられないため)", async () => {
  await render(SyncButton);
  await render(SyncStatus);
  let finish = pendingSync();
  await button.click();
  finish("done");
  await expect.element(result).toHaveTextContent("同期しました。");
  finish = pendingSync();
  await button.click();
  await expectNoResult();
  finish("done");
  await expect.element(result).toHaveTextContent("同期しました。");
});

it("できなかった結果は、時間がたっても消さず、もう一度押したら、同期している間は消し、終わったら出し直す", async () => {
  await render(SyncButton);
  await render(SyncStatus);
  let finish = pendingSync();
  await button.click();
  // 押して出すまでは本物の時計で動かし、結果を出すところから偽にする(消す予定を、偽の時計に積ませるため)
  useFakeTimeouts();
  finish("notReceived");
  // ボタンは、同期を待ち終えてすぐ結果を出す(先に待ち始めたほうが先に動く)
  await vi.mocked(syncNow).mock.results[0]!.value;
  await tick();
  expect(result.element()).toHaveTextContent(FAILED);
  vi.advanceTimersByTime(NOTICE_SHOWN_MS);
  await tick();
  expect(result.element()).toHaveTextContent(FAILED);
  // 続けて押す・待つ道具は、本物の時計を使う
  vi.useRealTimers();
  finish = pendingSync();
  await button.click();
  await expectNoResult();
  finish("notReceived");
  await expect.element(result).toHaveTextContent(FAILED);
});

describe("終わる前に、大きく見る画面等(モーダルの dialog)が開いたとき", () => {
  // 押した後に dialog を開き、同期を終わらせる
  async function finishBehindDialog(outcome: SyncOutcome) {
    const finish = pendingSync();
    await render(SyncButton);
    await render(SyncStatus);
    await button.click();
    const dialog = openDialog();
    finish(outcome);
    await expect.element(button).toHaveAttribute("aria-busy", "false");
    return dialog;
  }

  it("できた結果は、閉じてから出す(後ろでは読まれず、しばらくすると消えるため)", async () => {
    const dialog = await finishBehindDialog("done");
    expect(syncStatus.result).toBeNull();
    dialog.close();
    await expect.element(result).toHaveTextContent("同期しました。");
  });

  it("できなかった結果は、待たずに出す(残り、閉じたときに読ませ直すため)", async () => {
    await finishBehindDialog("notReceived");
    expect(syncStatus.result).toBe("failed");
  });
});

describe("ほかの知らせが出たままのとき(結果は、その裏に隠れる)", () => {
  // 操作の結果の読み上げ。同期の知らせの囲みとは別の囲みに入る
  const said = page.getByText(/^同期(しました|できませんでした)。$/);
  const standing = page.getByText(/^メモをまだ受け取れていません。/);

  beforeEach(() => {
    fakeMemos.received = false;
    syncStatus.setReceiveFailing(true);
  });
  afterEach(resetSession);

  // 伝えていないこと。伝えた文はしばらくすると消えるため、消えるのを待たず、落ち着いたところで1度だけ見る
  async function expectNotSaid() {
    await quietPeriod();
    expect(said.query()).toBeNull();
  }

  // 知らせを出したまま押し、同期が終わるのを待たせておく
  async function pressBehindNotice(notice = standing) {
    const finish = pendingSync();
    await render(SyncButton);
    await render(SyncStatus);
    await render(Announcer);
    await expect.element(notice).toBeVisible();
    await button.click();
    await expect.element(button).toHaveAttribute("aria-busy", "true");
    return async (outcome: SyncOutcome) => {
      finish(outcome);
      await expect.element(button).toHaveAttribute("aria-busy", "false");
    };
  }

  it.each<[string, SyncOutcome, string]>([
    ["できた", "done", "同期しました。"],
    ["送れなくてできなかった", "notSent", "同期できませんでした。"],
    ["受け取れなくてできなかった", "notReceived", "同期できませんでした。"],
  ])("%sことを、読み上げだけに伝え、画面の知らせは変えない", async (_, outcome, message) => {
    const finish = await pressBehindNotice();
    const before = standing.element();
    await finish(outcome);
    await expect.element(said).toHaveTextContent(message);
    expect(isVisuallyHidden(said.element().parentElement!)).toBe(true);
    expect(standing.element()).toBe(before);
  });

  it.each([
    [
      "ほかのタブを長く待っている",
      () => syncStatus.setWaitingLong(true),
      /^同期に時間がかかっています。/,
    ],
    [
      "端末に保存できていない",
      () => syncStatus.setWritesFailing(true),
      /^この端末に保存できませんでした。/,
    ],
  ])("受け取り終えた後の知らせ(%s)でも、できなかったことを伝える", async (_, show, text) => {
    fakeMemos.received = true;
    show();
    const finish = await pressBehindNotice(page.getByText(text));
    await finish("notSent");
    await expect.element(said).toHaveTextContent("同期できませんでした。");
  });

  it("同期している間に知らせが変わったら、伝えない(変わった知らせが読まれるため)", async () => {
    const finish = await pressBehindNotice();
    syncStatus.setWaitingLong(true);
    await finish("notReceived");
    await expectNotSaid();
  });

  it("知らせが消えて、結果が知らせとして出たら、伝えない(2度読まないように)", async () => {
    const finish = await pressBehindNotice();
    fakeMemos.received = true;
    await finish("notReceived");
    await expect.element(page.getByText(FAILED)).toBeVisible();
    await expectNotSaid();
  });

  it("知らせがなければ、dialog の後ろで終わっても、閉じてから知らせとして出すだけで、伝えない(2度読まないように)", async () => {
    fakeMemos.received = true;
    const finish = pendingSync();
    await render(SyncButton);
    await render(SyncStatus);
    await render(Announcer);
    await button.click();
    const dialog = openDialog();
    finish("done");
    await expect.element(button).toHaveAttribute("aria-busy", "false");
    dialog.close();
    // 知らせとして出たものだけ(読み上げだけに伝えたものがあれば、2つになる)
    await quietPeriod();
    expect(said.elements()).toHaveLength(1);
  });

  it("知らせがなければ、できなかった後、dialog が閉じるまでに受け取れたら、伝えない(もう違う結果のため)", async () => {
    fakeMemos.received = true;
    const finish = pendingSync();
    await render(SyncButton);
    await render(SyncStatus);
    await render(Announcer);
    await button.click();
    const dialog = openDialog();
    finish("notReceived");
    await expect.element(button).toHaveAttribute("aria-busy", "false");
    syncStatus.received();
    flushSync();
    dialog.close();
    await expectNotSaid();
  });

  it("続けて押して、またできなかったら、知らせとして出し直すだけで、伝えない(前の結果を、出たままの知らせと取り違えないように)", async () => {
    fakeMemos.received = true;
    await render(SyncButton);
    await render(SyncStatus);
    await render(Announcer);
    for (let pressed = 0; pressed < 2; pressed++) {
      const finish = pendingSync();
      await button.click();
      finish("notReceived");
      await expect.element(page.getByText(FAILED)).toBeVisible();
      await expectNotSaid();
    }
  });

  it("同期している間にした操作の結果が画面に出ていたら、残して、伝えない", async () => {
    const finish = await pressBehindNotice();
    announce("「牛乳」を戻しました。", { onScreen: true });
    await finish("notReceived");
    await expectNotSaid();
    expect(page.getByText("「牛乳」を戻しました。").query()).not.toBeNull();
  });

  it("モーダルの dialog が開いていたら、閉じてから伝える", async () => {
    const finish = await pressBehindNotice();
    const dialog = openDialog();
    await finish("notReceived");
    await expectNotSaid();
    dialog.close();
    await expect.element(said).toBeInTheDocument();
  });

  it("dialog が閉じるまでに知らせが消えたら、伝えない(もう違う結果のため)", async () => {
    const finish = await pressBehindNotice();
    const dialog = openDialog();
    await finish("notReceived");
    fakeMemos.received = true;
    flushSync();
    dialog.close();
    await expectNotSaid();
  });

  it("端末に保存できていないものがあれば、できたとは伝えない(それは送れていないため)", async () => {
    syncStatus.setWritesFailing(true);
    const finish = await pressBehindNotice(page.getByText(/^この端末に保存できませんでした。/));
    await finish("done");
    await expectNotSaid();
  });

  it("サインインが要ると分かったら、伝えない(サインインし直した後には、古い結果のため)", async () => {
    // 初めての受け取りの知らせは、サインインが要ると消えるため、残る知らせで見る
    syncStatus.setWaitingLong(true);
    const finish = await pressBehindNotice(page.getByText(/^同期に時間がかかっています。/));
    fakeSession.signInRequired = true;
    await finish("notSent");
    await expectNotSaid();
  });
});

// アイコンが回っているか(付けたクラスではなく、動きが本当に動いているかで見る)
function spinning(container: HTMLElement): boolean {
  return container.querySelector("svg")!.getAnimations().length > 0;
}

it("同期している間は押せず、アイコンを回し、読み上げには待っていると伝える。終わったら戻す", async () => {
  const finish = pendingSync();
  const { container } = await render(SyncButton);
  await button.click();
  await expect.element(button).toBeDisabled();
  expect(spinning(container)).toBe(true);
  expect(spinner(button.element())).toBeNull();
  // 回るアイコンは、押せないボタンの薄い色ではなく、いつもの文字の色(薄いと、回っているのが見えにくいため)
  const icon = getComputedStyle(container.querySelector("svg")!).color;
  expect(icon).toBe(cssColor("var(--color-base-content)"));
  expect(icon).not.toBe(getComputedStyle(button.element()).color);
  await expect.element(button).toHaveAttribute("aria-busy", "true");
  finish("done");
  await expect.element(button).toBeEnabled();
  expect(spinning(container)).toBe(false);
  await expect.element(button).toHaveAttribute("aria-busy", "false");
});

it("同期している間も、選択はボタンに残し、押しても重ねて同期しない(disabled にすると、選択がページへ外れ、キーボードで続けられないため)", async () => {
  const finish = pendingSync();
  await render(SyncButton);
  await button.click();
  await expect.element(button).toBeDisabled();
  await quietPeriod();
  await expect.element(button).toHaveFocus();
  await button.click({ force: true });
  expect(syncNow).toHaveBeenCalledOnce();
  finish("done");
});

it("動きを減らす設定の端末では、アイコンを回さず、回る印(止めた弧。app.css)に替える(押せない見た目は色だけで、分からない人がいるため)。ボタンの大きさは変えず、終わったら戻す", async () => {
  await emulateMedia([{ name: "prefers-reduced-motion", value: "reduce" }]);
  const finish = pendingSync();
  const { container } = await render(SyncButton);
  const before = placement(button.element());
  await button.click();
  await expect.element(button).toBeDisabled();
  await expect.element(button).toHaveAttribute("aria-busy", "true");
  expect(container.querySelector("svg")).toBeNull();
  expect(spinner(button.element())!.getBoundingClientRect().width).toBeGreaterThan(0);
  await expect.element(button).toHaveAccessibleName("同期");
  expect(placement(button.element())).toEqual(before);
  finish("done");
  await expect.element(button).toBeEnabled();
  expect(spinner(button.element())).toBeNull();
  expect(spinning(container)).toBe(false);
});

// いつ同期している見た目にするかは、first-receipt のテストで確かめている
describe("初めての受け取り", () => {
  beforeEach(() => {
    fakeMemos.received = false;
  });

  it("押していなくても、知らせと同時に、押したときと同じ見た目にし、受け取り終えたら戻す。選択はボタンに残す", async () => {
    useFakeTimeouts();
    const { container } = await render(SyncButton);
    await render(SyncStatus);
    button.element().focus();
    syncStatus.setReceiving(true);
    flushSync();
    expect(button.element()).toBeEnabled();
    expect(result.element()).toBeEmptyDOMElement();
    vi.advanceTimersByTime(RECEIVING_DELAY_MS);
    flushSync();
    expect(button.element()).toHaveAttribute("aria-disabled", "true");
    expect(button.element()).toHaveAttribute("aria-busy", "true");
    expect(spinning(container)).toBe(true);
    expect(result.element()).toHaveTextContent("メモを受け取っています。");
    expect(button.element()).toHaveFocus();
    fakeMemos.received = true;
    flushSync();
    expect(button.element()).toHaveAttribute("aria-busy", "false");
    expect(spinning(container)).toBe(false);
    expect(button.element()).toHaveFocus();
  });

  it("途中で押してできなかったら、結果は残さない(受け取り終えたときに、隠れていた「できませんでした」が出ないように)", async () => {
    syncStatus.setReceiveFailing(true);
    const finish = pendingSync();
    await render(SyncButton);
    await render(SyncStatus);
    await button.click();
    await expect.element(button).toBeDisabled();
    finish("notReceived");
    await expect.element(button).toBeEnabled();
    await expect.element(result).toMatchTextContent("メモをまだ受け取れていません。");
    fakeMemos.received = true;
    await expectNoResult();
  });

  it("途中で押して受け取り終えたら、できたことを結果に出す", async () => {
    syncStatus.setReceiveFailing(true);
    const finish = pendingSync();
    await render(SyncButton);
    await render(SyncStatus);
    await button.click();
    await expect.element(button).toBeDisabled();
    fakeMemos.received = true;
    finish("done");
    await expect.element(result).toHaveTextContent("同期しました。");
  });
});
