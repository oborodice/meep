import type { Page } from "playwright";
import { expect, it, vi } from "vitest";
import { slowDown } from "../../../audit/scripts/app/failures.ts";
import { fixSlowdown, slowDownToPhone, slowdownFor } from "./phone-speed.ts";

vi.mock("../../../audit/scripts/app/failures.ts");

it("速い PC ほど、CPU を遅くする。スマホより遅い PC は、そのまま使う", () => {
  expect([1760, 880, 440, 200].map(slowdownFor)).toEqual([4, 2, 1, 1]);
});

it("測るたびの小さな違いでは、倍率を変えない", () => {
  expect(slowdownFor(900)).toBe(slowdownFor(860));
});

it("倍率を決めておけば、速さを測らずに、その倍率で遅くする", async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  const evaluate = vi.fn();
  const tab = { evaluate } as unknown as Page;
  fixSlowdown(3);
  await slowDownToPhone(tab);
  expect(slowDown).toHaveBeenCalledWith(tab, 3);
  expect(evaluate).not.toHaveBeenCalled();
});
