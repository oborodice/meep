import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { main } from "./stand-in-for-gh.ts";

const root = fileURLToPath(new URL("../../../..", import.meta.url));
const SKILLS = ".claude/skills";
const SHARED = `${SKILLS}/working-rules/scripts`;
const REPO = "repos/{owner}/{repo}";
// 実在しない代理。代わりがなく、本物の gh が動いても、GitHub には届かない
const NOWHERE = { HTTPS_PROXY: "http://127.0.0.1:9", HTTP_PROXY: "http://127.0.0.1:9" };
// 1つのコマンドを待つ上限。spawnSync の間は Vitest の時間切れが働かないため、プロセスの方を止める。
// publish.ts は、代わりが CI の結果を知らないと、5分近く聞き直す。
// CPU が4つの PC で、8つのプロセスに CPU を使わせて測ると、一番遅くて2.1秒だったため、その約9倍にする(2027-01-01)
const COMMAND_LIMIT_MS = 20_000;
// 初めの用意と1つのテストの上限。コマンドを続けて動かす
const LIMIT_MS = 3 * COMMAND_LIMIT_MS;

let folder: string;
// 写しの隣の gh を PATH の先頭に置いて、写しの中で動かす
function inCopy(command: string, ...args: string[]) {
  const PATH = `${join(folder, "try/bin")}:${process.env.PATH}`;
  const { status, stdout, stderr } = spawnSync(command, args, {
    cwd: join(folder, "try/repo"),
    env: { ...process.env, ...NOWHERE, PATH },
    encoding: "utf8",
    timeout: COMMAND_LIMIT_MS,
    killSignal: "SIGKILL",
  });
  return { status, stdout, stderr };
}
function succeed(command: string, ...args: string[]): string {
  const { status, stdout, stderr } = inCopy(command, ...args);
  expect(status, `${command} ${args.join(" ")}\n${stdout}${stderr}`).toBe(0);
  return stdout;
}
const state = () => readFileSync(join(folder, "try/github.json"), "utf8");
const bodyFile = () => join(folder, "body.md");

// 小さなリポジトリから写しを作り、issue・PR・コメントを1つずつ、スキルのスクリプトで置く
beforeAll(() => {
  folder = realpathSync(mkdtempSync(join(tmpdir(), "stand-in-for-gh-test-")));
  const source = join(folder, "source");
  mkdirSync(source);
  // 写しの中でも、ここにあるスキルが動くように。.agents をまるごとつなぐと、prepare-worktree.ts が、ここのパッケージを入れ始める
  for (const name of [".agents/skills", ".agents/project/settings.json", ".claude"]) {
    mkdirSync(dirname(join(source, name)), { recursive: true });
    symlinkSync(join(root, name), join(source, name));
  }
  const inSource = (command: string, ...args: string[]) =>
    expect(spawnSync(command, args, { cwd: source, encoding: "utf8" })).toMatchObject({
      status: 0,
    });
  const names = ["-c", "user.name=a", "-c", "user.email=a@example.com"];
  inSource("git", "init", "-q", "-b", "main");
  inSource("git", "add", ".");
  inSource("git", ...names, "commit", "-q", "-m", "Start");
  const copy = join(root, SKILLS, "audit-bugs/scripts/throwaway-copy.ts");
  inSource(process.execPath, copy, join(folder, "try"));

  succeed("git", "config", "user.name", "a");
  succeed("git", "config", "user.email", "a@example.com");
  writeFileSync(bodyFile(), "The button is blue.");
  succeed("node", `${SHARED}/open-issue.ts`, "--label", "bug", bodyFile(), "Blue button");
  // コメントが1つもないうちも、ない issue は、ないと言う
  expect(inCopy("gh", "api", `${REPO}/issues/402/comments`).stderr).toContain("HTTP 404");
  succeed("gh", "api", `${REPO}/issues/9001/comments`, "-f", "body=Since when?");
  for (const branch of ["blue", "red"]) {
    succeed("git", "switch", "-q", "-c", branch, "--track", "origin/main");
    commit(`${branch}.txt`, `Start with ${branch}`);
    succeed("git", "push", "-q", "origin", branch);
  }
  commit("赤.txt", "Make the button red");
  publish("Closes #9001", "Red button");
  succeed("gh", "api", `${REPO}/issues/9002/comments`, "-f", "body=Darker, please");
}, LIMIT_MS);
afterAll(() => rmSync(folder, { recursive: true }));

function commit(file: string, message: string) {
  writeFileSync(join(folder, "try/repo", file), message);
  succeed("git", "add", file);
  succeed("git", "commit", "-q", "-m", message);
}

function publish(opening: string, ...title: string[]): string {
  const sections = ["What changed", "Decisions", "Checked", "Left"];
  const text = sections.map((name) => `## ${name}\n\nNothing`).join("\n\n");
  writeFileSync(bodyFile(), `${opening}\n\n${text}\n`);
  const script = `${SKILLS}/work-issue/scripts/publish.ts`;
  return succeed(
    "node",
    script,
    "--make-public",
    "--label",
    "bug",
    "--check",
    "true",
    bodyFile(),
    ...title,
  );
}

// 写しのプロジェクトが、必須の checks の名前を書いていないとき
it.each([
  ["ワークフローがあれば、1つの checks が通ったとする", [".github/workflows/ci.yml"], "ci"],
  ["CI がなければ、checks はないとする", [], ""],
])("%s", (_, files, names) => {
  const top = join(folder, `elsewhere-${files.length}`);
  for (const file of [".git", ...files]) {
    mkdirSync(dirname(join(top, file)), { recursive: true });
    writeFileSync(join(top, file), "");
  }
  vi.spyOn(process, "cwd").mockReturnValue(top);
  const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  const path = `${REPO}/commits/${"0".repeat(40)}/check-runs`;
  expect(main(["api", path, "--jq", ".check_runs[] | .name"], fakeShell([]), top)).toBe(0);
  expect(write.mock.calls.join("").trim()).toBe(names);
});

// スキルの文が勧める、gh api のコマンド。代わりが知らないままでよいものは、ここに挙げる
const LEFT_OUT = [
  // CI のログ。代わりの CI は落ちない
  /\/actions\/jobs\//,
  // 履歴のコミットの元の PR は、写しにはない
  /\/commits\/<commit>\/pulls/,
  // ほかのリポジトリの issue
  /repos\/<owner>\/<name>/,
];
const commands = [
  ...readFileSync(join(root, ".agents/skills/work-issue/SKILL.md"), "utf8").matchAll(
    /`(gh api [^`]+)`/g,
  ),
]
  .map(([, command]) => command!)
  .filter((command) => !LEFT_OUT.some((left) => left.test(command)));

it("work-issue の文の、gh api のコマンドを拾う", () => {
  expect(commands.length).toBeGreaterThan(5);
});

// 置いた issue と PR に、前のテストがしたことの続きをする。テストごとに写しを作ると、何倍も遅くなるため、1つの写しで続け、
// テストを混ぜて動かすとき(--sequence.shuffle.tests)も、ここは書いた順のままにする。
// 途中に足すテストは、後のテストが読むもの(題・本文・ラベル・コメント・コミット・番号等)を変えない
describe("1つの写しで続ける", { shuffle: false, timeout: LIMIT_MS }, () => {
  // スクリプトが、代わりの知らないことを聞き始めると、ここで落ちる
  describe("issue から PR と、その続きまでのスクリプトが動く", () => {
    it("publish.ts は PR を書き換え、CI が通ったと出す", () => {
      const printed = publish("Part of #9001");
      expect(printed).toContain("https://github.invalid/made-up/repository/pull/9002\n");
      expect(printed).toMatch(/^success\tstatic\t.*\nsuccess\ttest\t/m);
      const pull = succeed(
        "gh",
        "api",
        `${REPO}/pulls/9002`,
        "--jq",
        ".title, .labels[].name, .body",
      );
      expect(pull).toMatch(/^Red button\nbug\nPart of #9001\n/);
    });

    it("read-record.ts は、新しい作業では issue と、そのための PR を出す", () => {
      const record = succeed("node", `${SKILLS}/work-issue/scripts/read-record.ts`, "9001");
      expect(record).toContain("Blue button [open, opened ");
      expect(record).toContain("The button is blue.");
      expect(record).toMatch(/#9002 \(.*#9001, by OWNER\) Red button/);
      expect(record).toContain("issuecomment-1:\nSince when?");
      expect(record).not.toContain("Darker");
    });

    it("read-record.ts は、続きでは PR のコメント・コミット・ファイルも出す(main が進んでいても)", () => {
      succeed("git", "switch", "-q", "main");
      commit("main.txt", "Move on");
      succeed("git", "push", "-q", "origin", "main");
      succeed("git", "switch", "-q", "red");
      const record = succeed("node", `${SKILLS}/work-issue/scripts/read-record.ts`, "9001", "9002");
      expect(record).toContain("Red button [open] red into main");
      expect(record).toContain("issuecomment-2:\nDarker, please");
      expect(record).toMatch(
        /=== Commits\n[0-9a-f]{7} Start with red\n[0-9a-f]{7} Make the button red\n\n/,
      );
      expect(record).toContain("=== Files\nred.txt\n赤.txt\n");
    });

    it("find-issues.ts は、issue の本文と PR のコメントの語を見つける", () => {
      const found = succeed("node", `${SHARED}/find-issues.ts`, "is blue", "darker");
      expect(found).toContain("#9001 (open, by OWNER) Blue button [is blue]");
      expect(found).toContain("#9002 (pull request, open, by OWNER) Red button [darker]");
    });

    it("pr-conflicts.ts と what-to-read.ts は、PR のコミットを番号で取り寄せる", () => {
      expect(succeed("node", `${SKILLS}/merge-pr/scripts/pr-conflicts.ts`)).toContain(
        "No open pull request conflicts",
      );
      const read = succeed("node", `${SKILLS}/review-pr/scripts/what-to-read.ts`, "9002");
      expect(read).toContain("Pull request #9002 by maintainer, from inside");
      succeed("git", "fetch", "-q", "origin", "refs/pull/9002/head");
      expect(succeed("git", "rev-parse", "FETCH_HEAD")).toBe(succeed("git", "rev-parse", "red"));
    });

    it("題だけを変えると、ほかはそのまま残り、コミットの数も返る", () => {
      succeed("gh", "api", "-X", "PATCH", `${REPO}/pulls/9002`, "-f", "title=Dark red button");
      const filter = ".title, .commits, (.labels | length), (.body | length > 9), .merged_at";
      const pull = succeed("gh", "api", `${REPO}/pulls/9002`, "--jq", filter);
      expect(pull).toBe("Dark red button\n2\n1\ntrue\n\n");
    });
  });

  it.each(commands)("work-issue の文のコマンドが動く: %s", (command) => {
    const filled = command
      .replace(/(issues|pulls)\/<(?:number|pr)>/, "$1/9002")
      .replace("<id>", "2")
      .replace("<base>", "main")
      .replace("<branch>", "blue")
      .replace("<title>", "Another")
      .replace("@<file>", `@${bodyFile()}`)
      .replace("> <file>", "");
    expect(filled).not.toMatch(/<\w+>/);
    succeed("sh", "-c", filled);
  });

  it("文のコマンドで送ったものが、残っている", () => {
    const read = (path: string, filter: string) =>
      succeed("gh", "api", `${REPO}/${path}`, "--jq", filter).trimEnd().split("\n");
    const bodies = (issue: number) =>
      JSON.parse(read(`issues/${issue}/comments`, "[.[].body]")[0]!);
    const text = readFileSync(bodyFile(), "utf8");
    // 文のコマンドは、9002 に書き足し、2 のコメントを書き換える
    expect(bodies(9001)).toEqual(["Since when?"]);
    expect(bodies(9002)).toEqual([text, text]);
    expect(read("issues/9002/comments", ".[].id")).toEqual(["2", "3"]);
    succeed("gh", "api", `${REPO}/issues/9001/comments`, "-f", "body=@a\nb");
    succeed("sh", "-c", `echo piped | gh api '${REPO}/issues/9001/comments' -F body=@-`);
    expect(bodies(9001)).toEqual(["Since when?", "@a\nb", "piped\n"]);
    expect(read("pulls", ".[].number")).toEqual(["9003", "9002"]);
    succeed(
      "gh",
      "api",
      `${REPO}/issues/9003`,
      "-X",
      "PATCH",
      "-f",
      "labels[]=a",
      "-f",
      "labels[]=b",
    );
    succeed("gh", "api", `${REPO}/issues/9003`, "-X", "PATCH", "-f", "title=Other");
    expect(read("issues/9003", ".labels[].name")).toEqual(["a", "b"]);
    const fields = ["-f", "title=Plain", "-f", "body=", "--jq", ".labels[].name"];
    expect(succeed("gh", "api", `${REPO}/issues`, ...fields)).toBe("");
  });
});

describe("知らないことには、答えずに失敗し、コマンドを言う", { timeout: LIMIT_MS }, () => {
  it.each([
    ["GraphQL を使うコマンド", ["pr", "view", "9002", "--json", "body"]],
    ["知らない場所", ["api", `${REPO}/milestones`]],
    ["知らない方法", ["api", "-X", "PUT", `${REPO}/pulls/9002/merge`]],
    ["本物の名前で書いたリポジトリ", ["api", "repos/oborodice/meep/issues"]],
    ["知らない条件", ["api", `${REPO}/issues?milestone=1`]],
    ["送れない値", ["api", `${REPO}/issues/9001`, "-X", "PATCH", "-f", "milestone=1"]],
    ["送れない state", ["api", `${REPO}/issues/9001`, "-X", "PATCH", "-f", "state=close"]],
    ["知らない state", ["api", `${REPO}/issues?state=close`]],
    ["PR に直に付けるラベル", ["api", `${REPO}/pulls/9002`, "-X", "PATCH", "-f", "labels[]=a"]],
    ["= のない値", ["api", `${REPO}/issues/9001/comments`, "-f", "body"]],
    ["同じ名前の2つの値", ["api", `${REPO}/issues/9001/comments`, "-f", "body=a", "-f", "body=b"]],
    [
      "知らない項目(文字列の間)",
      ["api", `${REPO}/issues/9001`, "--jq", '"\\(.title)" + .closed_at + "a"'],
    ],
    ["知らない項目(. の後)", ["api", `${REPO}/issues/9001`, "--jq", ".title, .closed_at"]],
    ["知らない項目({ } の中)", ["api", `${REPO}/issues`, "--jq", ".[] | {title, closed_at}"]],
  ])("%s", (_, args) => {
    const before = state();
    const { status, stdout, stderr } = inCopy("gh", ...args);
    expect(status).not.toBe(0);
    expect(stdout).toBe("");
    expect(stderr).toContain("The stand-in for gh doesn't know");
    expect(stderr).toContain(`gh ${args.join(" ")}`);
    expect(state()).toBe(before);
  });

  it.each([
    ["ない issue", ["api", `${REPO}/issues/402`], "HTTP 404"],
    ["ない issue のコメント", ["api", `${REPO}/issues/402/comments`], "HTTP 404"],
    ["ない issue へのコメント", ["api", `${REPO}/issues/402/comments`, "-f", "body=a"], "HTTP 404"],
    ["ない PR のレビュー", ["api", `${REPO}/pulls/402/reviews`], "HTTP 404"],
    ["PR でない番号の PR", ["api", `${REPO}/pulls/9001`], "HTTP 404"],
    ["足りない値", ["api", `${REPO}/issues`, "-f", "title=a"], "body is missing (HTTP 422)"],
    [
      "push していないコミットの CI",
      ["api", `${REPO}/commits/${"0".repeat(40)}/check-runs`],
      "Not a valid object name",
    ],
    [
      "コミットのないブランチの PR",
      [
        "api",
        `${REPO}/pulls`,
        "-f",
        "title=a",
        "-f",
        "body=b",
        "-f",
        "base=main",
        "-f",
        "head=main",
      ],
      "No commits between main and main (HTTP 422)",
    ],
    [
      "もう PR のあるブランチ",
      [
        "api",
        `${REPO}/pulls`,
        "-f",
        "title=a",
        "-f",
        "body=b",
        "-f",
        "base=main",
        "-f",
        "head=red",
      ],
      "already exists for red (HTTP 422)",
    ],
  ])("%sは、わけを言って断る", (_, args, reason) => {
    const { status, stderr } = inCopy("gh", ...args);
    expect(status).toBe(1);
    expect(stderr).toContain(reason);
  });
});

it("issue を閉じられ、閉じたものは、state=all でだけ見せる", () => {
  const before = state();
  const close = ["-X", "PATCH", "-f", "state=closed", "--jq", ".state"];
  expect(succeed("gh", "api", `${REPO}/issues/9001`, ...close)).toBe("closed\n");
  const changed = JSON.parse(state());
  writeFileSync(join(folder, "try/github.json"), JSON.stringify(changed));
  const numbers = (query: string) =>
    succeed("gh", "api", `${REPO}/issues${query}`, "--jq", ".[].number").split("\n");
  expect(numbers("")).not.toContain("9001");
  expect(numbers("?state=all")).toContain("9001");
  // 読むだけの頼みは、ファイルを書き直さない(書き直すと、形が変わる)
  expect(state()).toBe(JSON.stringify(changed));
  writeFileSync(join(folder, "try/github.json"), before);
});

// ほかは、スクリプトが PATH から呼ぶものなので、本物の git と jq で確かめる
it.each([
  ["--help", 0],
  ["--no-such-flag", WRONG_ARGS],
  ["api", WRONG_ARGS],
])("引数が %s だけなら、何も動かさずに使い方を出す", (arg, status) => {
  const print = vi.spyOn(console, status === 0 ? "log" : "error").mockImplementation(() => {});
  const shell = fakeShell([]);
  expect(main([arg], shell, "/nonexistent")).toBe(status);
  expect(print).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
  expect(shell.ran).toEqual([]);
});

it("写しの git は、GitHub のアドレスには push しない", () => {
  const { status, stderr } = inCopy("git", "push", "https://github.invalid/a/b.git", "red");
  expect(status).not.toBe(0);
  expect(stderr).toContain("transport 'https' not allowed");
});
