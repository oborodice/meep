import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { page } from "vitest/browser";
import { start } from "./start";
import { storageUsable } from "./lib/storage/storage-usable";

// アプリ(start.ts。start.browser.test.ts で確かめる)と、保存できるかの確かめ(storage-usable.test.ts)は置き換え、
// どちらに進むかだけを見る
vi.mock("./start", () => ({ start: vi.fn() }));
vi.mock("./lib/storage/storage-usable", () => ({ storageUsable: vi.fn() }));

const UNUSABLE =
  "このブラウザの設定では使えません。このサイトのデータの保存を許可してから、再読み込みしてください。";

let runs = 0;

// main.ts を流す。読み込んだだけで動くため、テストごとに別の URL で読み込み直す
// (vi.resetModules の後に読み込み直しても、2回目から動かなかったため。main.ts が読み込むものは、元のままになる)
async function runMain(): Promise<HTMLElement> {
  const target = document.createElement("div");
  target.id = "app";
  document.body.append(target);
  onTestFinished(() => target.remove());
  runs += 1;
  await import(/* @vite-ignore */ `./main.ts?run=${runs}`);
  return target;
}

beforeEach(() => {
  vi.mocked(storageUsable).mockReturnValue(true);
});

it("端末に保存できれば、#app でアプリを始める", async () => {
  const target = await runMain();
  expect(start).toHaveBeenCalledExactlyOnceWith(target);
  expect(target).not.toHaveTextContent(UNUSABLE);
});

it("端末に保存できなければ、アプリを始めず、#app に使えないと出す", async () => {
  vi.mocked(storageUsable).mockReturnValue(false);
  const target = await runMain();
  await expect.element(page.getByText(UNUSABLE)).toBeInTheDocument();
  expect(target).toContainElement(page.getByText(UNUSABLE).element() as HTMLElement);
  expect(start).not.toHaveBeenCalled();
});
