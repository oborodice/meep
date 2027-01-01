import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { realShell } from "../../working-rules/scripts/shell.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { failuresOf, main } from "./rehearse-each-failure.ts";
import { LEFT, RAN } from "./rehearse.ts";

let folder: string;
const account = () => join(folder, "account.json");
const installed = () => join(folder, "clone/node_modules/.package-lock.json");
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "each-failure-test-"));
  mkdirSync(join(folder, "clone/node_modules"), { recursive: true });
  writeFileSync(installed(), "前のパッケージ");
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => rmSync(folder, { recursive: true }));

// 人が読む行と、残ったものの後ろには、ほかの行も混ざる。警告は、毎回違う
let warnings = 0;
const output = (ran: string[], exitCode: number, deployed: string, told = "") =>
  `前の行\n${told}\n\n${RAN}\n${ran.join("\n")}\n${LEFT}\nexit code:   ${exitCode}\ndeployed:    ${deployed}\nR2:          none\n(node:7) Warning ${++warnings}\n`;
const DEPLOY = ["npm run deploy", "npm run build"];
const WHOLE = output(DEPLOY, 0, "next");

// rehearse.ts の代わりに、頼まれるたびに、runs の次のものを返す。asked は、rehearse.ts に渡されたもの
function rehearsing(runs: (() => string)[]) {
  const shell = fakeShell([], { "git -C": "abc" });
  const asked: string[] = [];
  const attempt: typeof shell.attempt = (_, args) => {
    const [given, ...rest] = args.slice(args.findIndex((arg) => arg.endsWith("rehearse.ts")) + 1);
    expect(given).toBe(folder);
    asked.push(rest.join(" "));
    return { succeeded: true, output: runs.shift()!(), stopped: false };
  };
  return { shell: { ...shell, attempt }, asked, ran: shell.ran };
}
const printed = () => vi.mocked(console.log).mock.calls.flat().join("\n");

it("頼んだコマンドのほかの1つ1つに、起こすことを決める。同じものが2度動けば、何番目かも", () => {
  const ran = [
    "npm run deploy",
    "cf d1 list --name a",
    "cf deploy",
    "cf d1 list --name a",
    "cf d1 migrations apply 1",
  ];
  expect(failuresOf(ran).map(({ flags }) => flags.join(" "))).toEqual([
    "--fail cf d1 list --name a --nth 1",
    "--fail-after cf d1 list --name a --nth 1",
    "--fail cf deploy --nth 1",
    "--fail-after cf deploy --nth 1",
    "--answer-no cf deploy --nth 1",
    "--fail cf d1 list --name a --nth 2",
    "--fail-after cf d1 list --name a --nth 2",
    "--fail cf d1 migrations apply 1 --nth 1",
    "--fail-after cf d1 migrations apply 1 --nth 1",
    "--answer-no cf d1 migrations apply 1 --nth 1",
  ]);
});

it("一覧を読むだけの cf は、何も聞かないため、No とは答えない", () => {
  const lists = [
    "cf d1 list --name a",
    "cf workers deployments list --worker a",
    "cf d1 migrations list 1",
  ];
  expect(failuresOf(["npm run deploy", ...lists]).map(({ flags }) => flags[0])).toEqual(
    lists.flatMap(() => ["--fail", "--fail-after"]),
  );
});

it("何番目かは、rehearse.ts と同じく、その文字で始まるものを数える", () => {
  const ran = ["npm run update", "npm ci --quiet", "npm ci"];
  expect(failuresOf(ran).at(-1)!.flags).toEqual(["--fail-after", "npm ci", "--nth", "2"]);
});

it("動かすたびに名前の変わる一時ファイルは、起こすコマンドにも、何番目かを数えるのにも、入れない", () => {
  const deploy = (folder: string) => `cf deploy --tag 1 --secrets-file /tmp/${folder}/secrets.json`;
  const ran = ["npm run deploy", deploy("a"), deploy("b")];
  expect(failuresOf(ran).map(({ flags }) => flags.join(" "))).toEqual([
    "--fail cf deploy --tag 1 --nth 1",
    "--fail-after cf deploy --tag 1 --nth 1",
    "--answer-no cf deploy --tag 1 --nth 1",
    "--fail cf deploy --tag 1 --nth 2",
    "--fail-after cf deploy --tag 1 --nth 2",
    "--answer-no cf deploy --tag 1 --nth 2",
  ]);
});

it("mise exec の行は、すぐ次の行と同じコマンドのため、飛ばす", () => {
  const ran = ["npm run update", "mise install", "mise exec -- npm ci", "npm ci"];
  expect(failuresOf(ran).map(({ line }) => line)).toEqual([
    "mise install",
    "mise install",
    "npm ci",
    "npm ci",
  ]);
});

it("失敗させては、残ったものからもう一度動かし、どう終わったかを出して、出力を全部残す", () => {
  const { shell, asked } = rehearsing([
    () => WHOLE,
    () => output(DEPLOY, 1, "nothing", "Failed: npm run build"),
    () => WHOLE,
    () => output(DEPLOY, 1, "nothing", "Failed: npm run build"),
    () => output(DEPLOY, 0, "v0.1.0"),
  ]);
  expect(main([folder, "deploy"], shell)).toBe(0);
  expect(asked).toEqual([
    "deploy",
    "deploy --fail npm run build --nth 1",
    "deploy",
    "deploy --fail-after npm run build --nth 1",
    "deploy",
  ]);
  expect(printed()).toBe(`0 without a failure: exit code: 0
    deployed:    next
    R2:          none
1 npm run build, made to fail: exit code: 1
    deployed:    nothing
    R2:          none
    last line: Failed: npm run build
  run again: ends as 0 did
2 npm run build, made to look failed after its work: exit code: 1
    deployed:    nothing
    R2:          none
    last line: Failed: npm run build
  run again: exit code: 0
    deployed:    v0.1.0
    R2:          none
Putting ${folder} back`);
  expect(readFileSync(join(folder, "runs/1.txt"), "utf8")).toContain("Failed: npm run build");
  expect(readFileSync(join(folder, "runs/2-again.txt"), "utf8")).toContain("v0.1.0");
});

it("もう一度動かしたときに、残ったものが同じでも、失敗して終われば、そう出す", () => {
  const { shell } = rehearsing([
    () => WHOLE,
    ...Array.from({ length: 4 }, () => () => output(DEPLOY, 1, "next")),
  ]);
  main([folder, "deploy"], shell);
  expect(printed()).toContain(
    "run again: exit code: 1\n    deployed:    next\n    R2:          none",
  );
});

it("失敗させる前と終わりに、アカウント・ビルド・コミット・パッケージを、始めの状態に戻す", () => {
  writeFileSync(account(), "前");
  mkdirSync(join(folder, "account/meep"), { recursive: true });
  const table = join(folder, "account/meep/d1.sqlite");
  writeFileSync(table, "前の表");
  const built = join(folder, "clone/.cloudflare");
  const seen: string[] = [];
  const run = () => {
    seen.push(
      `${readFileSync(account(), "utf8")} ${readFileSync(table, "utf8")} ${existsSync(built)}`,
    );
    writeFileSync(account(), "後");
    writeFileSync(table, "後の表");
    mkdirSync(built, { recursive: true });
    return WHOLE;
  };
  const { shell, ran } = rehearsing(Array.from({ length: 5 }, () => run));
  // 2つ目の失敗の間に、パッケージが入れ替わる
  const attempt: typeof shell.attempt = (...args) => {
    if (seen.length === 3) writeFileSync(installed(), "後のパッケージ");
    return shell.attempt(...args);
  };
  main([folder, "deploy"], { ...shell, attempt });
  expect(seen).toEqual([
    "前 前の表 false",
    "前 前の表 false",
    "後 後の表 true",
    "前 前の表 false",
    "後 後の表 true",
  ]);
  expect([readFileSync(account(), "utf8"), existsSync(built)]).toEqual(["前", false]);
  const clone = join(folder, "clone");
  expect(ran).toEqual([
    `git -C ${clone} rev-parse HEAD`,
    `git -C ${clone} checkout -q abc`,
    `git -C ${clone} checkout -q abc`,
    `git -C ${clone} checkout -q abc`,
    `(${clone}) ${join(folder, "bin/npm")} ci`,
  ]);
});

it("終われば、控えと、前の回の出力を残さない", () => {
  writeFileSync(account(), "前");
  mkdirSync(join(folder, "runs"));
  writeFileSync(join(folder, "runs/30.txt"), "前の回");
  const { shell } = rehearsing(Array.from({ length: 5 }, () => () => WHOLE));
  main([folder, "deploy"], shell);
  expect(existsSync(join(folder, "before"))).toBe(false);
  expect(existsSync(join(folder, "runs/30.txt"))).toBe(false);
});

it("失敗させても 0 で終われば、最後の行は、断りではないため、出さない", () => {
  const { shell } = rehearsing(Array.from({ length: 5 }, () => () => WHOLE));
  main([folder, "deploy"], shell);
  expect(printed()).not.toContain("last line");
});

it("失敗させなくても失敗するなら、比べるものがないため、その出力の場所を出して 1 で終わる", () => {
  const { shell, asked } = rehearsing([() => output(DEPLOY, 1, "nothing")]);
  expect(main([folder, "deploy"], shell)).toBe(1);
  expect(asked).toEqual(["deploy"]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("runs/0.txt"));
});

it("エラーの出力も、残す出力に入れて受け取る", () => {
  const { shell } = rehearsing([]);
  const attempt = vi.fn<typeof shell.attempt>(() => realShell.attempt("true", []));
  main([folder, "deploy"], { ...shell, attempt });
  const [command, [flag, line, name]] = attempt.mock.calls[0]!;
  const both = [flag!, line!, name!, "sh", "-c", "echo 出力; echo エラー >&2"];
  expect(execFileSync(command, both, { encoding: "utf8" })).toBe("出力\nエラー\n");
});

it("途中で消えたパッケージを入れ直せなければ、写しで打つコマンドを出して 1 で終わる", () => {
  const clone = join(folder, "clone");
  const shell = fakeShell([`${join(folder, "bin/npm")} ci`], { "git -C": "abc" });
  const attempt = () => {
    rmSync(join(clone, "node_modules"), { recursive: true });
    return { succeeded: false, output: "", stopped: true };
  };
  expect(main([folder, "deploy"], { ...shell, attempt })).toBe(1);
  expect(console.error).toHaveBeenCalledWith(
    `failed: ${join(folder, "bin/npm")} ci\nRun in ${clone}: ${join(folder, "bin/npm")} ci\nThen delete ${join(folder, "before")}`,
  );
});

it("写しを読めなければ、何も変えていないため、控えを残さずに 1 で終わる", () => {
  const shell = fakeShell([`git -C ${join(folder, "clone")} rev-parse HEAD`]);
  expect(main([folder, "deploy"], shell)).toBe(1);
  expect(existsSync(join(folder, "before"))).toBe(false);
});

it("途中で殺された回の控えが残っていれば、何も動かさずに、訳を出して 1 で終わる", () => {
  mkdirSync(join(folder, "before"));
  mkdirSync(join(folder, "runs"));
  writeFileSync(join(folder, "runs/1.txt"), "殺された回の出力");
  const { shell, asked } = rehearsing([]);
  expect(main([folder, "deploy"], shell)).toBe(1);
  expect(asked).toEqual([]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("An earlier run was cut off"));
  expect(existsSync(join(folder, "before"))).toBe(true);
  expect(existsSync(join(folder, "runs/1.txt"))).toBe(true);
});

it("頼んだ失敗が起きなければ、うまくいったと取り違えないように、そう出す", () => {
  const { shell } = rehearsing(Array.from({ length: 5 }, () => () => WHOLE));
  let runs = 0;
  const attempt: typeof shell.attempt = (...args) => {
    const run = shell.attempt(...args);
    if (++runs !== 2) return run;
    return { ...run, succeeded: false, output: `${run.output}Nothing was made to go wrong: a\n` };
  };
  expect(main([folder, "deploy"], { ...shell, attempt })).toBe(0);
  expect(printed()).toContain("made to fail: it didn't happen: Nothing was made to go wrong: a");
});

it("更新では、上げる先の版も渡す", () => {
  const { shell, asked } = rehearsing([() => output(["npm run update"], 0, "next")]);
  expect(main([folder, "update", "next"], shell)).toBe(0);
  expect(asked).toEqual(["update next"]);
});

it.each([
  ["リハーサルができなければ", { output: "no such tag", stopped: false }, "no such tag"],
  ["途中で止められたら", { output: WHOLE, stopped: true }, "Stopped"],
])("%s、理由を出し、始めの状態に戻して、1 で終わる", (_, result, reason) => {
  writeFileSync(account(), "前");
  const { shell } = rehearsing([]);
  const attempt = () => {
    writeFileSync(account(), "後");
    return { succeeded: false, ...result };
  };
  expect(main([folder, "deploy"], { ...shell, attempt })).toBe(1);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining(reason));
  expect(readFileSync(account(), "utf8")).toBe("前");
});

it("写しがなければ、先にすることを出して 1 で終わる", () => {
  const shell = fakeShell([]);
  expect(main([join(folder, "none"), "deploy"], shell)).toBe(1);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("run rehearse.ts start"));
  expect(shell.ran).toEqual([]);
});

it.each([
  ["何もない", []],
  ["することがない", ["x"]],
  ["start を頼まれた", ["x", "start", "next"]],
  ["deploy に版が付いている", ["x", "deploy", "next"]],
  ["update に版がない", ["x", "update"]],
  ["update に版が2つある", ["x", "update", "next", "v0.2.0"]],
  ["知らないフラグがある", ["x", "deploy", "--fail"]],
])("%sときは、何もせずに使い方を出す", (_, args) => {
  const shell = fakeShell([]);
  expect(main(args, shell)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
});
