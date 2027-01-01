import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../../working-rules/scripts/args.ts";
import { fakeShell } from "../../../working-rules/scripts/test/fake-shell.ts";
import { pretendNothingRuns } from "../test/nothing-runs.ts";
import { main } from "./readme-gif.ts";

const HAS_FFMPEG = "ffmpeg -version";

let folder: string;
// コマを置く所と、前に作った GIF
let dir: string;
let gif: string;
const makeTemp = () => {
  mkdirSync(dir);
  return dir;
};
const record = vi.fn(async () => [
  { file: "0.png", ms: 1500 },
  { file: "1.png", ms: 700 },
]);

// GIF を作るときは、読んだコマの一覧を、そのまま GIF として書く ffmpeg。broken なら、書きかけて失敗する
function shellWithFfmpeg({ broken = false } = {}) {
  const shell = fakeShell([]);
  const { read } = shell;
  shell.read = (command, args, cwd) => {
    const output = read(command, args, cwd);
    const list = args.indexOf("-i") + 1;
    if (command === "ffmpeg" && list > 0) {
      writeFileSync(args.at(-1)!, broken ? "" : readFileSync(args[list]));
      if (broken) throw new Error("disk full");
    }
    return output;
  };
  return shell;
}

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "readme-gif-test-"));
  dir = join(folder, "frames");
  gif = join(folder, "meep.gif");
  writeFileSync(gif, "前の GIF");
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  pretendNothingRuns();
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

it("空のデータから用意し、写したコマを、終わりなくくり返す GIF にして、長さと大きさを出す", async () => {
  const shell = shellWithFfmpeg();
  expect(await main(["4500"], shell, { record, makeTemp, gif })).toBe(0);
  expect(shell.ran.slice(0, 2)).toEqual([HAS_FFMPEG, "rm -rf .cloudflare/state"]);
  expect(record).toHaveBeenCalledWith(4500, dir);
  // 最後のコマは、もう1度並べないと、長さが効かない
  const list = "file '0.png'\nduration 1.5\nfile '1.png'\nduration 0.7\nfile '1.png'";
  expect(readFileSync(gif, "utf8")).toBe(list);
  expect(shell.ran.at(-1)).toContain(" -loop 0 ");
  expect(console.log).toHaveBeenCalledWith(`${gif}: 2.2 s, ${list.length} bytes`);
  expect(existsSync(dir)).toBe(false);
});

it("ffmpeg がなければ、何も消さず、写さずに、理由を出して1で終わる", async () => {
  const shell = fakeShell([HAS_FFMPEG]);
  expect(await main(["4500"], shell, { record, makeTemp, gif })).toBe(1);
  expect(shell.ran).toEqual([HAS_FFMPEG]);
  expect(record).not.toHaveBeenCalled();
  expect(console.error).toHaveBeenCalledWith(`failed: ${HAS_FFMPEG}`);
});

it("使えないポートなら、何も消さずに、理由を出して1で終わる", async () => {
  vi.unstubAllGlobals(); // 本物の fetch は、このポートを、つながずに断る
  const shell = fakeShell([]);
  expect(await main(["6000"], shell, { record, makeTemp, gif })).toBe(1);
  expect(shell.ran).toEqual([]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("6000: bad port"));
});

it("GIF にする途中で失敗したら、前の GIF を残し、コマは消して、理由を出して1で終わる", async () => {
  const shell = shellWithFfmpeg({ broken: true });
  expect(await main(["4500"], shell, { record, makeTemp, gif })).toBe(1);
  expect(readFileSync(gif, "utf8")).toBe("前の GIF");
  expect(existsSync(dir)).toBe(false);
  expect(console.error).toHaveBeenCalledWith("disk full");
});

it("写す間にその場で終わらせられても、コマを残さない", async () => {
  const before = process.listeners("exit");
  const stopped = async () => {
    expect(existsSync(dir)).toBe(true);
    // プロセスが終わるときに呼ばれるもの
    for (const listener of process.listeners("exit"))
      if (!before.includes(listener)) listener.call(process, 1);
    expect(existsSync(dir)).toBe(false);
    throw new Error("stopped");
  };
  expect(await main(["4500"], fakeShell([]), { record: stopped, makeTemp, gif })).toBe(1);
  expect(console.error).toHaveBeenCalledWith("stopped");
  expect(process.listeners("exit")).toEqual(before);
});

it.each([[[]], [["x"]], [["4500", "4501"]], [["4500", "--fast"]]])(
  "引数が %j なら、何もせずに使い方を出す",
  async (args) => {
    const shell = fakeShell([]);
    expect(await main(args, shell, { record, makeTemp, gif })).toBe(WRONG_ARGS);
    expect(shell.ran).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: "));
  },
);
