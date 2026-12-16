import { expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { contrastWithBackground } from "../../../test/color";
import { formatMemoTime } from "./memo-time";
import MemoTimes from "./MemoTimes.svelte";

const CREATED = Date.UTC(2026, 11, 1, 0, 30);
const UPDATED = Date.UTC(2026, 11, 17, 5, 5);
const times = page.getByText(/^作成/);

it("作成と更新の日時を、同じ書き方で並べる", async () => {
  await render(MemoTimes, { createdAt: CREATED, updatedAt: UPDATED });
  await expect
    .element(times)
    .toHaveTextContent(`作成 ${formatMemoTime(CREATED)} · 更新 ${formatMemoTime(UPDATED)}`);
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

it("渡したクラスを足す(置く場所に合わせるため)", async () => {
  await render(MemoTimes, { createdAt: CREATED, updatedAt: UPDATED, class: "text-right" });
  await expect.element(times).toBeVisible();
  expect(getComputedStyle(times.element()).textAlign).toBe("right");
});
