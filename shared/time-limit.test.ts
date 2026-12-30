import { expect, it, vi } from "vitest";
import { useFakeTimeouts } from "./test/fake-timeouts";
import { inTime } from "./time-limit";

it("決まった長さのうちに終われば、その結果を返し、後から時間切れにしない", async () => {
  useFakeTimeouts();
  const late = vi.fn(() => "late");
  expect(await inTime(Promise.resolve("done"), 10, late)).toBe("done");
  await vi.advanceTimersByTimeAsync(10);
  expect(late).not.toHaveBeenCalled();
});

it("決まった長さを過ぎたら、渡した関数の結果にする。投げたら失敗にする", async () => {
  useFakeTimeouts();
  const endless = new Promise<string>(() => {});
  const returned = inTime(endless, 10, () => "late");
  const thrown = inTime(endless, 10, () => {
    throw new Error("Too long");
  }).catch((error: Error) => error.message);
  await vi.advanceTimersByTimeAsync(9);
  expect(await Promise.race([returned, "waiting"])).toBe("waiting");
  await vi.advanceTimersByTimeAsync(1);
  expect([await returned, await thrown]).toEqual(["late", "Too long"]);
});
