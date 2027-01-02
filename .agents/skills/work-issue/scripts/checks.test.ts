import { beforeEach, describe, expect, it, vi } from "vitest";
import { saysChecks, passesChecks } from "./checks.ts";
import { realShell } from "../../working-rules/scripts/shell.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";

const TOP = "git rev-parse --show-toplevel";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("saysChecks", () => {
  it.each([
    ["コマンドがある", { check: ["mypy src", "ruff check"] }, true],
    ["確かめるものがないと言う", { "nothing-to-check": true }, true],
    ["どちらもない", {}, false],
    ["両方ある", { check: ["mypy src"], "nothing-to-check": true }, false],
    ["空のコマンドがある", { check: ["mypy src", " "] }, false],
  ])("%sとき、引数が合うか", (_, given, says) => {
    expect(saysChecks(given)).toBe(says);
  });
});

describe("passesChecks", () => {
  it("どのコマンドも、リポジトリの一番上で順に動かし、全部通れば true", () => {
    const shell = fakeShell([], { [TOP]: "/work" });
    expect(passesChecks(shell, ["mypy src", "ruff check"])).toBe(true);
    expect(shell.ran).toEqual([TOP, "(/work) sh -c mypy src", "(/work) sh -c ruff check"]);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("落ちれば、どれかを言って false とし、残りは流さない", () => {
    const shell = fakeShell(["sh -c mypy src"]);
    expect(passesChecks(shell, ["mypy src", "ruff check"])).toBe(false);
    expect(shell.ran).toEqual([TOP, "sh -c mypy src"]);
    expect(console.error).toHaveBeenCalledWith("this check failed: mypy src");
  });

  it("1つもなければ、確かめていないと言い、落ちたともしない", () => {
    expect(passesChecks(fakeShell([]), [])).toBe(true);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("nothing was checked"));
  });

  it("シェルの書き方のコマンドも、そのまま動く", () => {
    expect(passesChecks(realShell, ["true && test a = 'a'"])).toBe(true);
    expect(passesChecks(realShell, ["true && test a = 'b'"])).toBe(false);
  });
});
