import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { applyTextSpacing } from "../test/text-spacing";
import { quietPeriod } from "../test/wait";
import { onTextStyleChange } from "./text-style";

function watched() {
  const listener = vi.fn();
  onTestFinished(onTextStyleChange(listener));
  return listener;
}

// 前のテストで変えたスタイルを外したときの知らせが届き終えてから、見張り始める
beforeEach(quietPeriod);

it("変わらなければ知らせない(見張り始めたときも)", async () => {
  const listener = watched();
  await quietPeriod();
  expect(listener).not.toHaveBeenCalled();
});

it("文字の間・行の高さが変わったら知らせる", async () => {
  const listener = watched();
  applyTextSpacing();
  await expect.poll(() => listener.mock.calls.length).toBe(1);
});

it("行の高さだけが変わっても知らせる", async () => {
  onTestFinished(() => void document.body.style.removeProperty("line-height"));
  const listener = watched();
  document.body.style.lineHeight = "3";
  await expect.poll(() => listener.mock.calls.length).toBe(1);
});

it("変わった後に元に戻っても、また知らせる", async () => {
  onTestFinished(() => void document.body.style.removeProperty("letter-spacing"));
  const listener = watched();
  document.body.style.letterSpacing = "0.5em";
  await expect.poll(() => listener.mock.calls.length).toBe(1);
  document.body.style.removeProperty("letter-spacing");
  await expect.poll(() => listener.mock.calls.length).toBe(2);
});

it("見本が取り除かれても、置き直して、変わったら1回だけ知らせる(前の見張りを残さない)", async () => {
  watched();
  [...document.body.querySelectorAll("span[aria-hidden]")]
    .filter((span) => span.textContent === "あ a")
    .forEach((span) => span.remove());
  const listener = watched();
  applyTextSpacing();
  await expect.poll(() => listener.mock.calls.length).toBe(1);
  await quietPeriod();
  expect(listener).toHaveBeenCalledOnce();
});

it("やめたら、変わっても知らせない", async () => {
  const listener = vi.fn();
  onTextStyleChange(listener)();
  applyTextSpacing();
  await quietPeriod();
  expect(listener).not.toHaveBeenCalled();
});
