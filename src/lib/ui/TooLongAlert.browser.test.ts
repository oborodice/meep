import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { isErrorColor } from "../../test/color";
import { isVisuallyHidden } from "../../test/visually-hidden";
import { setBrowserTextSize } from "../../test/text-size";
import { leadingWarning } from "../../test/warning";
import { lengthLabel, spokenLengthLabel } from "./length-label";
import TooLongAlert, { tooLongInput } from "./TooLongAlert.svelte";

const MAX = 1_000;
const TOO_LONG = "あ".repeat(MAX + 1);
const props = { message: "メモが長すぎます", max: MAX, id: "too-long" };

const alert = page.getByRole("alert");
// 入力欄に結び付ける知らせ(文字数も含む)
const notice = () => document.getElementById("too-long")!;

it("長すぎるなら、文字数と上限を添えた知らせを、注意の印を前に付けて赤で出し、すぐ読み上げる", async () => {
  await render(TooLongAlert, { ...props, text: TOO_LONG });
  await expect.element(alert).not.toBeEmptyDOMElement();
  await expect.element(page.getByText(`（${lengthLabel(TOO_LONG, MAX)}）。`)).toBeVisible();
  expect(await isErrorColor(notice())).toBe(true);
  expect(leadingWarning(notice())).not.toBeNull();
});

it("すぐ読み上げるのは決まった文だけにし、文字数は入れない(打つたびに、知らせ全体を読み直さないように)", async () => {
  await render(TooLongAlert, { ...props, text: TOO_LONG });
  await expect.element(alert).not.toBeEmptyDOMElement();
  expect(alert.element().textContent!.trim()).toBe("メモが長すぎます");
});

it("文字数の前の文は、渡されたものにする", async () => {
  await render(TooLongAlert, { ...props, message: "名前が長すぎます", text: TOO_LONG });
  await expect.element(alert).toHaveTextContent("名前が長すぎます");
});

it("上限ちょうどなら、何も出さず、場所も取らない(読み上げの囲みは置いておく)", async () => {
  await render(TooLongAlert, { ...props, text: "あ".repeat(MAX) });
  await expect.element(alert).toBeEmptyDOMElement();
  expect(notice().textContent).toBe("");
  expect(notice().querySelector("svg")).toBeNull();
  expect(getComputedStyle(notice()).position).toBe("absolute");
});

it("書いた文字が変わったら、出すかを決め直す(読み上げの囲みは置いたまま、中身だけを出す)", async () => {
  const { rerender } = await render(TooLongAlert, { ...props, text: "あ" });
  const region = alert.element();
  await rerender({ ...props, text: TOO_LONG });
  await expect.element(alert).not.toBeEmptyDOMElement();
  expect(alert.element()).toBe(region);
});

it("文字数は、見た目は「/」で区切って出し、読み上げには「/」を使わない文を読ませる", async () => {
  await render(TooLongAlert, { ...props, text: TOO_LONG });
  await expect
    .element(page.getByText(`（${lengthLabel(TOO_LONG, MAX)}）。`))
    .toHaveAttribute("aria-hidden", "true");
  expect(
    isVisuallyHidden(page.getByText(`（${spokenLengthLabel(TOO_LONG, MAX)}）。`).element()),
  ).toBe(true);
  expect(notice().textContent).toContain(spokenLengthLabel(TOO_LONG, MAX));
});

it("幅が足りないときは、文字数の途中では折り返さず、文字数ごと次の行に送る", async () => {
  await render(TooLongAlert, { ...props, text: TOO_LONG });
  const count = page.getByText(`（${lengthLabel(TOO_LONG, MAX)}）。`);
  const widthOf = (element: Element) => element.getBoundingClientRect().width;
  // 印・文・文字数を並べると、印との間の分だけ足りない幅(文字数の初めの方は、文の横に入る)
  const parts = [leadingWarning(notice())!, alert.element(), count.element()];
  notice().style.width = `${parts.reduce((sum, part) => sum + widthOf(part), 0)}px`;
  expect(count.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
    alert.element().getBoundingClientRect().bottom,
  );
  // 囲みではなく、文字の行の数を見る(囲みは、中で折り返しても1つのまま)
  const line = document.createRange();
  line.selectNodeContents(count.element());
  expect(line.getClientRects()).toHaveLength(1);
});

// 幅は、画面の幅 320px のスマホの、カードの中の幅
it("文字を大きくして、文字数だけでも1行に収まらなければ、文字数の途中で折り返し、はみ出さない", async () => {
  await setBrowserTextSize(32);
  await render(TooLongAlert, { ...props, text: "あ".repeat(100_001), max: 100_000 });
  notice().style.width = "238px";
  await expect.element(alert).not.toBeEmptyDOMElement();
  expect(notice().scrollWidth).toBeLessThanOrEqual(notice().clientWidth);
});

describe("入力欄に付ける結び付け(tooLongInput)", () => {
  it("長すぎるなら、誤りがあると印を付け、渡した ID の知らせを説明にする", () => {
    expect(tooLongInput(TOO_LONG, MAX, "too-long")).toEqual({
      "aria-invalid": true,
      "aria-describedby": "too-long",
    });
  });

  it("上限ちょうどなら、印も説明も付けない", () => {
    expect(tooLongInput("あ".repeat(MAX), MAX, "too-long")).toEqual({
      "aria-invalid": false,
      "aria-describedby": undefined,
    });
  });
});
