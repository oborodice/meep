import { afterEach, expect, it, vi } from "vitest";
import { BUILD_ID_ENV, buildId } from "./build-id.ts";

afterEach(() => {
  vi.useRealTimers();
});

it("初めて呼ばれたら、その時刻から印を作り、環境変数に置く", () => {
  vi.useFakeTimers({ now: 1_000_000 });
  const env: Record<string, string | undefined> = {};
  expect(buildId(env)).toBe((1_000_000).toString(36));
  expect(env[BUILD_ID_ENV]).toBe((1_000_000).toString(36));
});

it("2回目からは、時刻が進んでいても、初めに作った印を返す(設定を読み込み直しても、サーバーと画面で印をそろえるため)", () => {
  vi.useFakeTimers({ now: 1_000_000 });
  const env: Record<string, string | undefined> = {};
  const first = buildId(env);
  vi.advanceTimersByTime(50);
  expect(buildId(env)).toBe(first);
});

it("環境変数に印があれば、それを使う", () => {
  expect(buildId({ [BUILD_ID_ENV]: "given" })).toBe("given");
});
