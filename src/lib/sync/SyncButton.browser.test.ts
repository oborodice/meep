import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { emulateMedia } from "../../test/chromium";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { flushSync, tick } from "svelte";
import { useFakeTimeouts } from "#shared/test/fake-timeouts";
import { fakeMemos, resetMemos } from "../../test/fake-memos.svelte";
import { RECEIVING_DELAY_MS } from "./first-receipt.svelte";
import { syncNow } from "./sync";
import SyncButton from "./SyncButton.svelte";
import SyncStatus from "./SyncStatus.svelte";
import { syncStatus, type SyncOutcome } from "./sync-status.svelte";
import { NOTICE_SHOWN_MS } from "../shown-for.svelte";
import { openDialog } from "../../test/open-dialog";
import { quietPeriod } from "../../test/wait";
import { placement, spinner } from "../../test/placement";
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
