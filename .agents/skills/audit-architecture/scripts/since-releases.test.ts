import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import type { Settings } from "../../working-rules/scripts/settings.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { main } from "./since-releases.ts";

let printed: string[];
beforeEach(() => {
  printed = [];
  vi.spyOn(console, "log").mockImplementation((line: string) => void printed.push(line));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const SETTINGS: Settings = {
  runtimes: ["src"],
  apiDescription: "openapi.yml",
  migrations: "migrations/*.sql",
  keptNames: "meep",
  databaseVersion: "DB_VERSION",
};
const settings = () => SETTINGS;
const TAGS = "git tag --list v*";
const NAMES = (commit: string) => `git grep --no-color -hoE ["'\`]meep[^"'\`]*["'\`] ${commit} `;
const VERSION = (commit: string) =>
  `git grep --no-color -hoE DB_VERSION(: [A-Za-z]+)? = [0-9]+ ${commit} `;

// 版 v1 と今が同じリポジトリ。answers で、違うところだけを変える
const shellFor = (answers: Record<string, string> = {}) =>
  fakeShell([], {
    [TAGS]: "v1",
    "git ls-files -- migrations/*.sql": "migrations/0001_a.sql",
    "git show v1:openapi.yml": "paths: {}",
    "git show HEAD:openapi.yml": "paths: {}",
    [NAMES("v1")]: '"meep"\n"meep"',
    [NAMES("HEAD")]: '"meep"',
    [VERSION("v1")]: "DB_VERSION = 9",
    [VERSION("HEAD")]: "DB_VERSION = 9",
    ...answers,
  });

function section(title: string): string[] {
  const start = printed.indexOf(`\n## ${title}\n`);
  const length = printed.slice(start + 1).findIndex((line) => line.startsWith("\n"));
  return printed.slice(start + 1, length === -1 ? undefined : start + 1 + length);
}

it("何も変わっていなければ、どの見出しにも、変わっていないと出す", () => {
  expect(main([], shellFor(), settings)).toBe(0);
  expect(printed).toEqual([
    "\n# Since v1",
    "\n## openapi.yml\n",
    "(no change)",
    "\n## Migrations\n",
    "(no change)",
    "\n## Names on devices\n",
    "(no change)",
    "\n## DB_VERSION\n",
    "(no change)",
  ]);
});

it("版が複数あれば、版ごとに比べる", () => {
  main([], shellFor({ [TAGS]: "v1\nv2", "git show v2:openapi.yml": "paths: {}" }), settings);
  expect(printed.filter((line) => line.startsWith("\n# "))).toEqual([
    "\n# Since v1",
    "\n# Since v2",
  ]);
});

it("API の仕様で、消えた・変わった・足したところを、道のりを付けて出す。並べ替えただけなら出さない", () => {
  const before = `
parameters: [{ name: category, required: false }, { name: since, required: false }]
required: [id, body, images]
max: 10`;
  const after = `
parameters: [{ name: since, required: true }, { name: category, required: false }]
required: [body, id]
min: 1`;
  main(
    [],
    shellFor({ "git show v1:openapi.yml": before, "git show HEAD:openapi.yml": after }),
    settings,
  );
  expect(section("openapi.yml")).toEqual([
    "changed /parameters[since]/required: false -> true",
    "removed /required[images]: listed",
    "removed /max: 10",
    "added /min: 1",
  ]);
});

it("API の仕様で、空の並びや空の中身になったことも出す", () => {
  const answers = {
    "git show v1:openapi.yml": "security: [{ bearer: [] }]\nschema: { type: string }",
    "git show HEAD:openapi.yml": "security: []\nschema: {}",
  };
  main([], shellFor(answers), settings);
  expect(section("openapi.yml")).toEqual([
    "removed /security[0]/bearer: []",
    "removed /schema/type: string",
    "added /security: []",
    "added /schema: {}",
  ]);
});

it("版に入ったマイグレーションの書き換え・削除と、その後に足したものを出す。ほかの変わり方は、git の印のまま出す", () => {
  const diff =
    "M\tmigrations/0001_a.sql\nD\tmigrations/0002_b.sql\nA\tmigrations/0003_c.sql\nT\tmigrations/0004_d.sql";
  main([], shellFor({ "git diff --name-status --no-renames v1 HEAD": diff }), settings);
  expect(section("Migrations")).toEqual([
    "rewritten migrations/0001_a.sql",
    "removed migrations/0002_b.sql",
    "added migrations/0003_c.sql",
    "T migrations/0004_d.sql",
  ]);
});

it("端末に残る名前と、データベースの版の違いを出す", () => {
  const answers = { [NAMES("HEAD")]: '"meep-new"', [VERSION("HEAD")]: "DB_VERSION = 10" };
  main([], shellFor(answers), settings);
  expect(section("Names on devices")).toEqual(['only in v1: "meep"', 'only now: "meep-new"']);
  expect(section("DB_VERSION")).toEqual([
    "only in v1: DB_VERSION = 9",
    "only now: DB_VERSION = 10",
  ]);
});

it("設定に合うものが1つもなければ、変わっていないとせず、そう言う", () => {
  const nothing = {
    "git ls-files -- migrations/*.sql": "",
    [NAMES("v1")]: "",
    [NAMES("HEAD")]: "",
  };
  main([], shellFor(nothing), settings);
  expect(section("Migrations")).toEqual(["no file matches migrations/*.sql, then or now"]);
  expect(section("Names on devices")[0]).toMatch(/^nothing matches .*meep.*, then or now$/);
});

it("動かす所が設定になければ、共有のフォルダがあっても、どこでも探す", () => {
  const shell = shellFor();
  main([], shell, () => ({ keptNames: "meep", shared: "common" }));
  expect(shell.ran).toContainEqual(expect.stringMatching(/^git grep .*meep.* v1 -- :\(exclude\)/));
  const [grep = ""] = shell.ran.filter((command) => command.startsWith("git grep"));
  expect(grep).toContain(":(exclude)*.spec.* ");
  expect(grep).toContain(":(exclude).agents/project/settings.json");
  expect(printed[0]).toContain("Database version (databaseVersion)");
});

it("名前は、動かす所と共有のフォルダで探し、探せなければ、変わっていないとせずに 1 で終わる", () => {
  const shell = shellFor();
  main([], shell, () => ({ ...SETTINGS, shared: "common" }));
  expect(shell.ran).toContainEqual(
    expect.stringMatching(/^git grep .*meep.* v1 -- src common :\(exclude\)/),
  );
  const attempt: typeof shell.attempt = (command, args) =>
    args[0] === "grep"
      ? { succeeded: false, output: "fatal: bad object\n", stopped: false }
      : shell.attempt(command, args);
  expect(main([], { ...shell, attempt }, settings)).toBe(1);
  expect(console.error).toHaveBeenCalledWith("fatal: bad object");
});

it("設定にないものは、出さなかったと言い、残りを出す", () => {
  const spec = { "git show v1:api.json": '{ "a": 1 }', "git show HEAD:api.json": '{ "a": 2 }' };
  expect(main([], shellFor(spec), () => ({ apiDescription: "api.json" }))).toBe(0);
  expect(printed).toEqual([
    "Left out, since .agents/project/settings.json doesn't name it: Migrations (migrations), " +
      "Names on devices (keptNames), Database version (databaseVersion)",
    "\n# Since v1",
    "\n## api.json\n",
    "changed /a: 1 -> 2",
  ]);
});

it("設定に1つもなければ、何を書けばよいかを言って 1 で終わる", () => {
  expect(main([], shellFor(), () => ({}))).toBe(1);
  expect(console.error).toHaveBeenCalledWith(
    expect.stringMatching(/^Nothing to compare: .*apiDescription/),
  );
});

it("仕様のファイルが、その版にまだなければ、そう言う", () => {
  const shell = fakeShell(["git show v1:openapi.yml"], {
    [TAGS]: "v1",
    "git show HEAD:openapi.yml": "a: 1",
  });
  expect(main([], shell, () => ({ apiDescription: "openapi.yml" }))).toBe(0);
  expect(section("openapi.yml")).toEqual(["not there in v1"]);
});

it("タグがなければ、取り方を出して 1 で終わる", () => {
  expect(main([], shellFor({ [TAGS]: "" }), settings)).toBe(1);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("git fetch --tags origin"));
});

it.each([[["v1"]], [["--all"]]])("引数が %j なら、何も読まずに、使い方を出して終わる", (args) => {
  const shell = fakeShell([]);
  expect(main(args, shell)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});
