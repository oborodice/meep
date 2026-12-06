import { expect, it, onTestFinished, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { syncNow } from "./sync";
import { syncStatus } from "./sync-status.svelte";
import SyncButton from "./SyncButton.svelte";

// 送る・受け取る処理と、結果を出す先を置き換え、押したときに何を呼ぶかを見る
vi.mock("./sync", () => ({ syncNow: vi.fn() }));
vi.mock("./sync-status.svelte", () => ({ syncStatus: { showResult: vi.fn() } }));

const button = page.getByRole("button", { name: "同期する" });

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

it("読み上げとマウスを重ねたときに「同期する」と伝える", async () => {
  await render(SyncButton);
  await expect.element(button).toHaveAttribute("title", "同期する");
});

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

it("同期している間は押せず、アイコンを回す。終わったら戻す", async () => {
  const finish = pendingSync();
  const { container } = await render(SyncButton);
  const icon = () => container.querySelector("svg");
  await button.click();
  await expect.element(button).toBeDisabled();
  expect(icon()).toHaveClass("animate-spin");
  finish(true);
  await expect.element(button).toBeEnabled();
  expect(icon()).not.toHaveClass("animate-spin");
});
