import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fixSlowdown } from "./page/phone-speed.ts";
import { runOnPort } from "./run-on-port.ts";
import { fakeApp } from "./test/app.ts";

vi.mock("./page/phone-speed.ts");

const usage = "usage: it";
let app: ReturnType<typeof fakeApp>;
const read = async () => app;

beforeEach(() => {
  app = fakeApp();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("渡したポートで用意してから測り、測ったものを出す", async () => {
  const measure = vi.fn(async () => {
    expect(app.prepare).toHaveBeenCalledWith(4500);
    return "measured";
  });
  expect(await runOnPort({ usage, args: ["4500"], read }, measure)).toBe(0);
  expect(measure).toHaveBeenCalledWith(app, 4500, "");
  expect(console.log).toHaveBeenCalledWith("measured");
});

it("操作の組を選ぶスクリプトには、渡した組も渡す", async () => {
  const measure = vi.fn(async () => "");
  await runOnPort({ usage, args: ["4500", "screens"], read, picksActions: true }, measure);
  expect(measure).toHaveBeenCalledWith(app, 4500, "screens");
});

it("CPU を遅くするスクリプトでは、渡した倍率に決めてから測る。渡さなければ決めない", async () => {
  const measure = vi.fn(async () => "");
  const run = (args: string[]) => runOnPort({ usage, args, read, slows: true }, measure);
  await run(["4500"]);
  expect(fixSlowdown).not.toHaveBeenCalled();
  measure.mockImplementation(async () => {
    expect(fixSlowdown).toHaveBeenCalledWith(4);
    return "";
  });
  expect(await run(["4500", "--slowdown", "4"])).toBe(0);
});

it.each(["0", "x", "1.5"])("倍率が %s なら、何もせずに使い方を出す", async (times) => {
  const args = ["1", "--slowdown", times];
  expect(await runOnPort({ usage, args, read, slows: true }, async () => "")).toBe(WRONG_ARGS);
  expect(app.prepare).not.toHaveBeenCalled();
});

it("用意できなければ(ポートが使えない等)、測らずに、理由を出して1で終わる", async () => {
  app.prepare.mockRejectedValue(new Error("6000: bad port"));
  const measure = vi.fn(async () => "");
  expect(await runOnPort({ usage, args: ["6000"], read }, measure)).toBe(1);
  expect(measure).not.toHaveBeenCalled();
  expect(console.error).toHaveBeenCalledWith("6000: bad port");
});

it("測れなければ、理由を出して1で終わる", async () => {
  const measure = () => Promise.reject(new Error("lost"));
  expect(await runOnPort({ usage, args: ["4500"], read }, measure)).toBe(1);
  expect(console.error).toHaveBeenCalledWith("lost");
});

it("プロジェクトのファイルがなければ、測らずに、そのわけを出して1で終わる", async () => {
  const gone = () => Promise.reject(new Error("The project lacks app.ts."));
  const measure = vi.fn(async () => "");
  const args = ["4500", "edit"];
  expect(await runOnPort({ usage, args, read: gone, picksActions: true }, measure)).toBe(1);
  expect(measure).not.toHaveBeenCalled();
  expect(console.error).toHaveBeenCalledWith("The project lacks app.ts.");
  // --help でも、引数が違っても、使い方と一緒に言う
  const whole = "usage: it\n\nThe project lacks app.ts.";
  for (const args of [["--help"], []]) await runOnPort({ usage, args, read: gone }, measure);
  expect(console.log).toHaveBeenCalledWith(whole);
  expect(console.error).toHaveBeenLastCalledWith(whole);
});

it("--help は、組の名前と、プロジェクトのファイルの形も言う", async () => {
  await runOnPort({ usage, args: ["--help"], read, picksActions: true }, async () => "");
  expect(console.log).toHaveBeenCalledWith(
    expect.stringMatching(/^usage: it\nThe groups: edit, screens\n\n.*It exports/s),
  );
});

it.each([
  [[], false],
  [["x"], false],
  [["0"], false],
  [["1", "2"], false],
  [["1", "--slowdown", "4"], false],
  [["1"], true],
  [["1", "typing"], true],
  [["1", "edit", "edit"], true],
])("引数が %j(組を選ぶか: %s)なら、何もせずに使い方を出す", async (args, picksActions) => {
  expect(await runOnPort({ usage, args, read, picksActions }, async () => "")).toBe(WRONG_ARGS);
  expect(app.prepare).not.toHaveBeenCalled();
});
