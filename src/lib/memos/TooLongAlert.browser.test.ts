import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { MAX_BODY_LENGTH, lengthLabel, spokenLengthLabel } from "#shared/memo";
import { isErrorColor } from "../../test/color";
import { isVisuallyHidden } from "../../test/visually-hidden";
import { leadingWarning } from "../../test/warning";
import TooLongAlert, { tooLongInput } from "./TooLongAlert.svelte";

const alert = page.getByRole("alert");
// 入力欄に結び付ける知らせ(文字数も含む)
const notice = () => document.getElementById("too-long")!;

it("長すぎるなら、文字数と上限を添えた知らせを、注意の印を前に付けて赤で出し、すぐ読み上げる", async () => {
  const body = "あ".repeat(MAX_BODY_LENGTH + 1);
  await render(TooLongAlert, { body, id: "too-long" });
  await expect.element(alert).not.toBeEmptyDOMElement();
  await expect.element(page.getByText(`（${lengthLabel(body)}）。`)).toBeVisible();
  expect(await isErrorColor(notice())).toBe(true);
  expect(leadingWarning(notice())).not.toBeNull();
});

it("すぐ読み上げるのは決まった文だけにし、文字数は入れない(打つたびに、知らせ全体を読み直さないように)", async () => {
  await render(TooLongAlert, { body: "あ".repeat(MAX_BODY_LENGTH + 1), id: "too-long" });
  await expect.element(alert).not.toBeEmptyDOMElement();
  expect(alert.element().textContent!.trim()).toBe("メモが長すぎます");
});

it("上限ちょうどなら、何も出さず、場所も取らない(読み上げの囲みは置いておく)", async () => {
  await render(TooLongAlert, { body: "あ".repeat(MAX_BODY_LENGTH), id: "too-long" });
  await expect.element(alert).toBeEmptyDOMElement();
  expect(notice().textContent).toBe("");
  expect(notice().querySelector("svg")).toBeNull();
  expect(getComputedStyle(notice()).position).toBe("absolute");
});

it("本文が変わったら、出すかを決め直す(読み上げの囲みは置いたまま、中身だけを出す)", async () => {
  const { rerender } = await render(TooLongAlert, { body: "あ", id: "too-long" });
  const region = alert.element();
  await rerender({ body: "あ".repeat(MAX_BODY_LENGTH + 1), id: "too-long" });
  await expect.element(alert).not.toBeEmptyDOMElement();
  expect(alert.element()).toBe(region);
});

it("文字数は、見た目は「/」で区切って出し、読み上げには「/」を使わない文を読ませる", async () => {
  const body = "あ".repeat(MAX_BODY_LENGTH + 1);
  await render(TooLongAlert, { body, id: "too-long" });
  await expect
    .element(page.getByText(`（${lengthLabel(body)}）。`))
    .toHaveAttribute("aria-hidden", "true");
  expect(isVisuallyHidden(page.getByText(`（${spokenLengthLabel(body)}）。`).element())).toBe(true);
  expect(notice().textContent).toContain(spokenLengthLabel(body));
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
