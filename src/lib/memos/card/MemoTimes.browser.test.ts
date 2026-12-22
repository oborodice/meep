import { expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { contrastWithBackground } from "../../../test/color";
import { NARROWEST_WIDE, WIDEST_NARROW, setViewport } from "../../../test/viewport";
import { formatMemoTime } from "./memo-time";
import MemoTimes from "./MemoTimes.svelte";

const CREATED = Date.UTC(2026, 11, 1, 0, 30);
const UPDATED = Date.UTC(2026, 11, 17, 5, 5);
const times = page.getByText(/^作成/);

it.for([
  ["広い画面(768px から)では、作成と更新を「·」で区切って1行に", NARROWEST_WIDE, " · "],
  ["狭い画面(767px まで)では、作成の下に更新を、「·」なしで縦に", WIDEST_NARROW, "\n"],
] as const)("%s並べる。日時は同じ書き方で、1回ずつ出す", async ([, size, separator]) => {
  await setViewport(size);
  await render(MemoTimes, { createdAt: CREATED, updatedAt: UPDATED });
  await expect.element(times).toBeVisible();
  // innerText は、隠したものを除き、改行も含めて、見えるとおりに返す
  expect((times.element() as HTMLElement).innerText).toBe(
    `作成 ${formatMemoTime(CREATED)}${separator}更新 ${formatMemoTime(UPDATED)}`,
  );
});

it("作ってから一度も変えていなければ、作成だけ出す", async () => {
  await render(MemoTimes, { createdAt: CREATED, updatedAt: CREATED });
  await expect.element(times).toHaveTextContent(`作成 ${formatMemoTime(CREATED)}`);
  expect(times.element().textContent).not.toContain("更新");
});

it("日時は <time> で囲み、機械が読める書き方(世界協定時の ISO 8601)も持たせる", async () => {
  await render(MemoTimes, { createdAt: CREATED, updatedAt: UPDATED });
  await expect.element(times).toBeVisible();
  const datetimes = [...times.element().querySelectorAll("time")].map((time) => time.dateTime);
  expect(datetimes).toEqual(["2026-12-01T00:30:00.000Z", "2026-12-17T05:05:00.000Z"]);
});

it("本文より目立たない小さい文字(12px)で、控えめな色でも読める(比4.5以上)", async () => {
  await render(MemoTimes, { createdAt: CREATED, updatedAt: UPDATED });
  await expect.element(times).toBeVisible();
  expect(getComputedStyle(times.element()).fontSize).toBe("12px");
  expect(await contrastWithBackground(times.element())).toBeGreaterThanOrEqual(4.5);
});
