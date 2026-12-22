import { describe, expect, it, vi } from "vitest";
import { failureText, printFailure } from "./failure.ts";

describe("failureText", () => {
  it("Error なら、その message を返す(名前やスタックは付けない)", () => {
    expect(failureText(new TypeError("no such branch"))).toBe("no such branch");
  });

  it("Error でない値は、文字にして返す", () => {
    expect(failureText("stopped")).toBe("stopped");
    expect(failureText(42)).toBe("42");
  });
});

describe("printFailure", () => {
  it("理由を標準エラーに出し、標準出力には出さない", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    printFailure(new Error("gh: not found"));
    const text = (spy: typeof log) => spy.mock.calls.map((call) => call.join(" ")).join("\n");
    expect({ stdout: text(log), stderr: text(error) }).toEqual({
      stdout: "",
      stderr: "gh: not found",
    });
  });
});
