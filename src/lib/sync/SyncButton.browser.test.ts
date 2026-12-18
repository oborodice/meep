import { expect, it, onTestFinished, vi } from "vitest";
import { emulateMedia } from "../../test/chromium";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { syncNow } from "./sync";
import { syncStatus } from "./sync-status.svelte";
import SyncButton from "./SyncButton.svelte";
import { quietPeriod } from "../../test/wait";

// 送る・受け取る処理と、結果を出す先を置き換え、押したときに何を呼ぶかを見る
vi.mock("./sync", () => ({ syncNow: vi.fn() }));
vi.mock("./sync-status.svelte", () => ({ syncStatus: { showResult: vi.fn() } }));

const button = page.getByRole("button", { name: "同期" });

// 終わるまで待たせる同期。返した finish で、結果を決めて終わらせる
function pendingSync() {
  let finish!: (ok: boolean) => void;
  vi.mocked(syncNow).mockImplementation(() => new Promise((resolve) => (finish = resolve)));
  // mockImplementation は次のテストに残るため、戻す
  onTestFinished(() => {
    vi.mocked(syncNow).mockReset();
  });
  return (ok: boolean) => finish(ok);
}

it.each([
  ["できた", true],
  ["できなかった", false],
])("押したら同期し、終わったら%sことを結果に出す", async (_, ok) => {
  const finish = pendingSync();
  await render(SyncButton);
  await button.click();
  expect(syncNow).toHaveBeenCalledOnce();
  expect(syncStatus.showResult).not.toHaveBeenCalled();
  finish(ok);
  await vi.waitFor(() => expect(syncStatus.showResult).toHaveBeenCalledWith(ok));
});

// アイコンが回っているか(付けたクラスではなく、動きが本当に動いているかで見る)
function spinning(container: HTMLElement): boolean {
  return container.querySelector("svg")!.getAnimations().length > 0;
}

it("同期している間は押せず、アイコンを回す。終わったら戻す", async () => {
  const finish = pendingSync();
  const { container } = await render(SyncButton);
  await button.click();
  await expect.element(button).toBeDisabled();
  expect(spinning(container)).toBe(true);
  finish(true);
  await expect.element(button).toBeEnabled();
  expect(spinning(container)).toBe(false);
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
  finish(true);
});

it("動きを減らす設定の端末では、同期している間も回さない(押せない見た目で、最中だと分かる)", async () => {
  await emulateMedia([{ name: "prefers-reduced-motion", value: "reduce" }]);
  const finish = pendingSync();
  const { container } = await render(SyncButton);
  await button.click();
  await expect.element(button).toBeDisabled();
  expect(spinning(container)).toBe(false);
  finish(true);
  await expect.element(button).toBeEnabled();
});
