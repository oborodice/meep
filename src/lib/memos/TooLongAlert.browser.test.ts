import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { MAX_BODY_LENGTH, lengthLabel, spokenLengthLabel } from "#shared/memo";
import { isErrorColor } from "../../test/color";
import TooLongAlert, { tooLongInput } from "./TooLongAlert.svelte";

const alert = page.getByRole("alert");

it("長すぎるなら、文字数と上限を添えて、すぐ読み上げる知らせを赤で出す", async () => {
  const body = "あ".repeat(MAX_BODY_LENGTH + 1);
  await render(TooLongAlert, { body, id: "too-long" });
  await expect.element(alert.getByText(`メモが長すぎます（${lengthLabel(body)}）。`)).toBeVisible();
  expect(await isErrorColor(alert.element())).toBe(true);
  await expect.element(alert).toHaveAttribute("id", "too-long");
});

it("上限ちょうどなら、何も出さない", async () => {
  await render(TooLongAlert, { body: "あ".repeat(MAX_BODY_LENGTH), id: "too-long" });
  await expect.element(alert).not.toBeInTheDocument();
});

it("本文が変わったら、出すかを決め直す", async () => {
  const { rerender } = await render(TooLongAlert, { body: "あ", id: "too-long" });
  await expect.element(alert).not.toBeInTheDocument();
  await rerender({ body: "あ".repeat(MAX_BODY_LENGTH + 1), id: "too-long" });
  await expect.element(alert).toBeInTheDocument();
});

it("文字数は、見た目は「/」で区切って出し、読み上げには「/」を使わない文を読ませる", async () => {
  const body = "あ".repeat(MAX_BODY_LENGTH + 1);
  await render(TooLongAlert, { body, id: "too-long" });
  await expect
    .element(alert.getByText(`メモが長すぎます（${lengthLabel(body)}）。`))
    .toHaveAttribute("aria-hidden", "true");
  await expect
    .element(alert.getByText(`メモが長すぎます（${spokenLengthLabel(body)}）。`))
    .toHaveClass("sr-only");
});

describe("入力欄に付ける結び付け(tooLongInput)", () => {
  it("長すぎるなら、誤りがあると印を付け、渡した ID の知らせを説明にする", () => {
    expect(tooLongInput("あ".repeat(MAX_BODY_LENGTH + 1), "too-long")).toEqual({
      "aria-invalid": true,
      "aria-describedby": "too-long",
    });
  });

  it("上限ちょうどなら、印も説明も付けない", () => {
    expect(tooLongInput("あ".repeat(MAX_BODY_LENGTH), "too-long")).toEqual({
      "aria-invalid": false,
      "aria-describedby": undefined,
    });
  });
});
