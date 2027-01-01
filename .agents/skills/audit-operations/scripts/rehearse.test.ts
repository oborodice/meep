import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { realShell } from "../../working-rules/scripts/shell.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { main, type Run } from "./rehearse.ts";
import {
  ANSWER_NO_ENV,
  commandsFile,
  FAIL_AFTER_ENV,
  FAIL_ENV,
  NTH_ENV,
  SKIP_ENV,
} from "./stand-in.ts";

let folder: string;
let clone: string;
const run = vi.fn<Run>();

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "rehearse-test-"));
  clone = join(folder, "clone");
  run.mockReset().mockReturnValue(0);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(folder, { recursive: true });
});

function putClone(to = clone) {
  mkdirSync(join(to, "migrations/meta"), { recursive: true });
  writeFileSync(join(to, "migrations/0000_a.sql"), "");
  writeFileSync(join(to, ".dev.vars.example"), "PASSPHRASE='a'");
}

const TOP = "/repo/worktree";
const COMMON = "git rev-parse --path-format=absolute --git-common-dir";
const outputs = {
  "git rev-parse --show-toplevel": TOP,
  [COMMON]: "/repo/.git",
  "which git": "/usr/bin/git",
  "which npm": "/usr/bin/npm",
};

// git clone の代わりに、写しを置く
function cloningShell(to = clone) {
  const shell = fakeShell([], outputs);
  const read: typeof shell.read = (command, args, cwd) => {
    if (args[0] === "clone" && args.at(-1) === to) putClone(to);
    return shell.read(command, args, cwd);
  };
  return { ...shell, read };
}

it("start は、手元のフォルダを origin にして写しを作り、版を取り出して、パッケージを入れる", () => {
  const shell = cloningShell();
  expect(main([folder, "start", "v0.2.0"], shell, run)).toBe(0);
  const origin = join(folder, "origin.git");
  expect(shell.ran.filter((line) => !line.startsWith("which "))).toEqual([
    "git rev-parse --show-toplevel",
    COMMON,
    `git clone -q --bare /repo ${origin}`,
    `git --git-dir ${origin} fetch -q --update-shallow ${TOP} HEAD:refs/tags/next`,
    `git clone -q ${origin} ${clone}`,
    `git -C ${clone} checkout -q v0.2.0`,
  ]);
  expect(run).toHaveBeenCalledExactlyOnceWith(["ci"], clone, expect.anything());
  expect(readFileSync(join(clone, ".dev.vars.production"), "utf8")).toBe("PASSPHRASE='a'");
  const standIn = (name: string) => readFileSync(join(folder, "bin", name), "utf8");
  expect(standIn("cf")).toContain(`'${folder}' 'cf' "$@"`);
  // 本物を場所で指す(名前だけだと、代わりが自分を呼び続ける)
  expect(standIn("git")).toContain(`'${folder}' '/usr/bin/git' "$@"`);
  expect(standIn("npm")).toContain(`'${folder}' '/usr/bin/npm' "$@"`);
});

it("履歴の浅い clone の worktree からも、ブランチのないコミットまで、履歴の読める写しを作る", () => {
  const git = (cwd: string, ...args: string[]) => {
    const names = ["-c", "user.name=a", "-c", "user.email=a"];
    return realShell.read("git", [...names, ...args], join(folder, cwd));
  };
  git(".", "init", "-q", "-b", "main", "full");
  git("full", "commit", "-q", "--allow-empty", "-m", "Cut off");
  writeFileSync(join(folder, "full/.dev.vars.example"), "");
  git("full", "add", ".");
  git("full", "commit", "-q", "-m", "Last on main");
  git(".", "clone", "-q", "--depth", "1", `file://${folder}/full`, "shallow");
  git("shallow", "worktree", "add", "-q", "--detach", "../worktree");
  git("worktree", "commit", "-q", "--allow-empty", "-m", "On no branch");
  const read: typeof realShell.read = (command, args) =>
    realShell.read(command, args, join(folder, "worktree"));
  expect(main([join(folder, "try"), "start", "next"], { ...realShell, read }, run)).toBe(0);
  expect(git("try/clone", "log", "--format=%s")).toBe("On no branch\nLast on main");
});

it("start が置くコマンドは、空白や引用符のあるフォルダでも、代わりを動かす", () => {
  const odd = join(folder, "it's a folder");
  main([odd, "start", "v0.2.0"], cloningShell(join(odd, "clone")), run);
  execFileSync(join(odd, "bin/mise"), ["install", "a b"]);
  expect(readFileSync(commandsFile(odd), "utf8")).toBe("mise install a b\n");
});

it("パッケージを入れられなければ、その終わりの番号で終わる", () => {
  run.mockReturnValue(7);
  expect(main([folder, "start", "v0.2.0"], cloningShell(), run)).toBe(7);
});

it("start は、空でないフォルダには何もしない", () => {
  putClone();
  const shell = cloningShell();
  expect(main([folder, "start", "v0.2.0"], shell, run)).toBe(1);
  expect(shell.ran).toEqual([]);
});

it("サインインの印になるものを渡さず、代わりのコマンドを先に探させる", () => {
  const secrets = ["CLOUDFLARE_API_TOKEN", "CF_API_TOKEN", "WRANGLER_HOME"];
  for (const name of secrets) vi.stubEnv(name, "secret");
  putClone();
  main([folder, "deploy"], fakeShell([]), run);
  const env = run.mock.calls[0]![2];
  expect(Object.keys(env).filter((name) => secrets.includes(name))).toEqual([]);
  expect(env.HOME).toBe(join(folder, "home"));
  expect(env.XDG_CONFIG_HOME).toBe(join(folder, "home/.config"));
  expect(env.PATH).toBe(`${join(folder, "bin")}:${process.env.PATH}`);
});

it.each([
  ["決めた置き場所", "/cache", "/cache"],
  ["決めていなければ、本物のホームにあるもの", undefined, join(homedir(), ".npm")],
])("npm の置き場所は、%sを使い回す", (_, given, cache) => {
  vi.stubEnv("npm_config_cache", given);
  putClone();
  main([folder, "deploy"], fakeShell([]), run);
  expect(run.mock.calls[0]![2].npm_config_cache).toBe(cache);
});

it.each([
  ["deploy", ["deploy"], ["run", "deploy"]],
  ["update", ["update", "next"], ["run", "update", "--", "next"]],
])("%s は、写しの中でその版のコマンドを動かし、残ったものを出す", (_, args, command) => {
  putClone();
  run.mockImplementation(() => {
    writeFileSync(commandsFile(folder), "cf deploy\n");
    writeFileSync(
      join(folder, "account.json"),
      JSON.stringify({ databases: ["meep", "meep-work"], deployed: null }),
    );
    return 3;
  });
  const shell = fakeShell([], { [`git -C ${clone} describe`]: "v0.2.0" });
  expect(main([folder, ...args], shell, run)).toBe(0);
  expect(run).toHaveBeenCalledExactlyOnceWith(command, clone, expect.anything());
  const text = vi.mocked(console.log).mock.lastCall?.[0];
  expect(text).toContain("== What ran\ncf deploy\n");
  expect(text).toContain("exit code:   3\n");
  expect(text).toContain("clone:       v0.2.0\n");
  expect(text).toContain("deployed:    nothing\n");
  expect(text).toContain(
    "D1:          meep: 0 migrations applied; the clone's others: 0000_a.sql\n             meep-work: 0",
  );
});

it("デプロイした版と、当てたマイグレーションを出す", () => {
  putClone();
  writeFileSync(join(clone, "migrations/0001_b.sql"), "");
  const account = { databases: ["meep"], deployed: "abc" };
  writeFileSync(join(folder, "account.json"), JSON.stringify(account));
  const files = join(folder, "account/meep/v3/d1");
  mkdirSync(files, { recursive: true });
  const d1 = new DatabaseSync(join(files, "a.sqlite"));
  d1.exec("CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY, name TEXT)");
  d1.exec("INSERT INTO d1_migrations (name) VALUES ('0000_a.sql')");
  d1.close();
  const shell = fakeShell([], { [`git -C ${clone} describe --tags --always abc`]: "v0.1.0" });
  main([folder, "deploy"], shell, run);
  const text = vi.mocked(console.log).mock.lastCall?.[0];
  expect(text).toContain("deployed:    v0.1.0\n");
  expect(text).toContain("meep: 1 migrations applied; the clone's others: 0001_b.sql");
  rmSync(join(clone, "migrations/0001_b.sql"));
  main([folder, "deploy"], shell, run);
  expect(vi.mocked(console.log).mock.lastCall?.[0]).toContain("the clone's others: none");
});

it("何もまだなければ、そう出す", () => {
  putClone();
  main([folder, "deploy"], fakeShell([]), run);
  expect(vi.mocked(console.log).mock.lastCall?.[0]).toContain(
    "Workers:     none\nD1:          none\nR2:          none",
  );
});

it("できていた Worker と R2 も出す", () => {
  putClone();
  const account = { workers: ["meep"], databases: [], buckets: ["meep-images", "b"] };
  writeFileSync(join(folder, "account.json"), JSON.stringify(account));
  main([folder, "deploy"], fakeShell([]), run);
  const text = vi.mocked(console.log).mock.lastCall?.[0];
  expect(text).toContain("Workers:     meep\n");
  expect(text).toContain("R2:          meep-images, b");
});

it("起こすことを、代わりのコマンドに伝える", () => {
  putClone();
  const flags = [
    "--fail",
    "a",
    "--fail-after",
    "b",
    "--skip",
    "c",
    "--answer-no",
    "d",
    "--nth",
    "2",
  ];
  main([folder, "deploy", ...flags], fakeShell([]), run);
  expect(run.mock.calls[0]![2]).toMatchObject({
    [FAIL_ENV]: "a",
    [FAIL_AFTER_ENV]: "b",
    [SKIP_ENV]: "c",
    [ANSWER_NO_ENV]: "d",
    [NTH_ENV]: "2",
  });
});

it.each([
  ["--fail", "起きなければ、うまくいったと取り違えないよう、知らせて 1 で終わる", "", 1],
  ["--fail-after", "起きなければ、1 で終わる", "", 1],
  ["--skip", "起きなければ、1 で終わる", "", 1],
  ["--answer-no", "起きなければ、1 で終わる", "", 1],
  ["--fail", "起きれば、0 で終わる", "  <- made to fail\n", 0],
])("%s で起こすはずのことが%s", (flag, _, made, status) => {
  putClone();
  run.mockImplementation(() => {
    writeFileSync(commandsFile(folder), `cf deploy\n${made}`);
    return 0;
  });
  expect(main([folder, "deploy", flag, "cf deploy"], fakeShell([]), run)).toBe(status);
  const told = vi.mocked(console.error).mock.calls.flat().join("\n");
  expect(/^Nothing was made to go wrong: .*: cf deploy$/m.test(told)).toBe(status === 1);
});

it("前の回の記録を、今回のものと取り違えない", () => {
  putClone();
  writeFileSync(commandsFile(folder), "cf deploy\n  <- made to fail\n");
  expect(main([folder, "deploy", "--fail", "cf deploy"], fakeShell([]), run)).toBe(1);
});

it("写しがなければ、start を先に動かすよう出して 1 で終わる", () => {
  expect(main([folder, "deploy"], fakeShell([]), run)).toBe(1);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("run start first"));
  expect(run).not.toHaveBeenCalled();
});

it.each([
  ["何もない", []],
  ["することがない", ["x"]],
  ["知らないことを頼まれた", ["x", "restore"]],
  ["start に版がない", ["x", "start"]],
  ["start に版が2つある", ["x", "start", "v0.1.0", "v0.2.0"]],
  ["start で失敗を頼まれた", ["x", "start", "v0.2.0", "--fail", "a"]],
  ["deploy に版が付いている", ["x", "deploy", "v0.2.0"]],
  ["update に版がない", ["x", "update"]],
  ["update に版が2つある", ["x", "update", "v0.1.0", "v0.2.0"]],
  ["失敗させるコマンドがない", ["x", "deploy", "--fail"]],
  ["何番目かが数でない", ["x", "deploy", "--fail", "a", "--nth", "b"]],
  ["何番目かが 0", ["x", "deploy", "--fail", "a", "--nth", "0"]],
  ["何番目かだけを頼まれた", ["x", "deploy", "--nth", "2"]],
])("%sときは、何もせずに使い方を出す", (_, args) => {
  const shell = fakeShell([]);
  expect(main(args, shell, run)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
  expect(run).not.toHaveBeenCalled();
});
