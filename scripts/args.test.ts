import { describe, expect, it, vi } from "vitest";
import { readArgs, showUsage, WRONG_ARGS } from "./args.ts";

const USAGE = "usage: node a.ts [--new] <name>";
const OPTIONS = { new: { type: "boolean" } } as const;

const read = (args: string[]) =>
  readArgs(OPTIONS, (parsed) => parsed.positionals.length === 1, args);

describe("readArgs", () => {
  it("合う引数を、フラグと位置の引数に分けて返す", () => {
    expect(read(["fix", "--new"])).toMatchObject({ values: { new: true }, positionals: ["fix"] });
  });

  it("-- の後は、- で始まっても位置の引数になる", () => {
    expect(read(["--", "-1"])).toMatchObject({ positionals: ["-1"] });
  });

  it("--help は、そう返す", () => {
    expect(read(["--help"])).toEqual({ help: true });
  });

  it("数や組み合わせが合わなければ、理由なしで返す", () => {
    expect(read(["a", "b"])).toEqual({ help: false });
  });

  it.each([
    ["知らないフラグ", ["--old", "fix"], "--old"],
    ["値を取らないフラグに値", ["--new=yes", "fix"], "--new"],
  ])("%sは、何が違うかを返す", (_, args, named) => {
    const problem = read(args);
    expect(problem).toMatchObject({ help: false, reason: expect.stringContaining(named) });
  });
});

describe("showUsage", () => {
  // 出したものと終わりの番号
  function shown(problem: Parameters<typeof showUsage>[1]) {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const code = showUsage(USAGE, problem);
    const text = (spy: typeof log) => spy.mock.calls.map((call) => call.join(" ")).join("\n");
    return { code, stdout: text(log), stderr: text(error) };
  }

  it("--help なら、使い方を標準出力に出し、0 を返す", () => {
    expect(shown({ help: true })).toEqual({ code: 0, stdout: USAGE, stderr: "" });
  });

  it("理由がなければ、使い方だけを標準エラーに出し、合わない引数の番号を返す", () => {
    expect(shown({ help: false })).toEqual({ code: WRONG_ARGS, stdout: "", stderr: USAGE });
  });

  it("理由があれば、理由の後に使い方を出す", () => {
    expect(shown({ help: false, reason: "Unknown option '--old'" })).toEqual({
      code: WRONG_ARGS,
      stdout: "",
      stderr: `Unknown option '--old'\n${USAGE}`,
    });
  });
});
