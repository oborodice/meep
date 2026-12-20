import { expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import StorageUnusable from "./StorageUnusable.svelte";

it("アプリの名前の見出しの下に、保存を許可して読み込み直すよう伝える。ボタンは置かない", async () => {
  await render(StorageUnusable);
  await expect.element(page.getByRole("heading", { level: 1 })).toHaveTextContent("Test App");
  await expect
    .element(
      page.getByText(
        "このブラウザの設定では使えません。このサイトのデータの保存を許可してから、再読み込みしてください。",
      ),
    )
    .toBeVisible();
  expect(page.getByRole("button").elements()).toHaveLength(0);
});

it("サインイン画面と同じく、アイコンを上に、画面の真ん中に出す", async () => {
  await render(StorageUnusable);
  const icon = page.getByRole("main").element().querySelector("img")!;
  await expect.poll(() => icon.complete).toBe(true);
  expect(icon.getBoundingClientRect().width).toBe(64);
  const box = page.getByRole("main").element().firstElementChild!.getBoundingClientRect();
  expect(Math.abs(box.left + box.width / 2 - innerWidth / 2)).toBeLessThanOrEqual(1);
  expect(Math.abs(box.top + box.height / 2 - innerHeight / 2)).toBeLessThanOrEqual(1);
});
