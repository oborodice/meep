import { expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { MAX_BODY_LENGTH, lengthLabel } from "#shared/memo";
import TooLongAlert from "./TooLongAlert.svelte";

const alert = page.getByRole("alert");

it("長すぎるなら、文字数と上限を添えて、すぐ読み上げる知らせを赤で出す", async () => {
  const body = "あ".repeat(MAX_BODY_LENGTH + 1);
  await render(TooLongAlert, { body });
  await expect.element(alert).toHaveTextContent(`メモが長すぎます（${lengthLabel(body)}）。`);
  await expect.element(alert).toHaveClass("text-error");
});

it("上限ちょうどなら、何も出さない", async () => {
  await render(TooLongAlert, { body: "あ".repeat(MAX_BODY_LENGTH) });
  await expect.element(alert).not.toBeInTheDocument();
});

it("本文が変わったら、出すかを決め直す", async () => {
  const { rerender } = await render(TooLongAlert, { body: "あ" });
  await expect.element(alert).not.toBeInTheDocument();
  await rerender({ body: "あ".repeat(MAX_BODY_LENGTH + 1) });
  await expect.element(alert).toBeInTheDocument();
});
