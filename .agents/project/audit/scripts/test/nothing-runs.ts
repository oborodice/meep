// checkPort の fetch の代わり: どのポートでも、まだ何も動いていないときのように、つながらない
import { vi } from "vitest";

export function pretendNothingRuns(): void {
  const cause = { code: "ECONNREFUSED" };
  vi.stubGlobal("fetch", () => Promise.reject(new TypeError("fetch failed", { cause })));
}
