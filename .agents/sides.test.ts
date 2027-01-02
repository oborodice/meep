// どのプロジェクトにも入れるスキルと、決まった技術のスキルは、片方だけでも動くように、互いに頼らない。
// 両方が要る小さなものは、両方が持つ
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { numbersOf } from "./skills/audit/scripts/item-numbers.ts";
import { AGENTS, filesIn, isUnmoved, readIn, skillsIn, UNMOVED } from "./test/sides.ts";

// audit-sync は、ここに残る
const general = skillsIn("skills").filter((skill) => skill !== "audit-sync");
const stacks = skillsIn("stacks");
const isText = (path: string) => /\.(?:md|ts|json)$/.test(path);
const sideFiles = {
  general: general.flatMap((skill) => filesIn(`skills/${skill}`)).filter(isText),
  stacks: filesIn("stacks").filter(isText),
};

// path の文の、ほかのファイルを指す道のり(import・リンク・文の中の相対の道のり)を、.agents/ からにする。
// .claude/skills/ のように .agents/ の外を指すものは、そのまま残り、どの側のものでもない
const pointedAt = (path: string): string[] =>
  [...readIn(path).matchAll(/(?<![\w.])\.\.?\/[\w./<>-]+/g)].map(([target]) =>
    join("/", path, "..", target).slice(1),
  );

const linesWith = (path: string, words: RegExp): string[] =>
  readIn(path)
    .split("\n")
    .filter((line) => words.test(line))
    .map((line) => `${path}: ${line}`);

it("どのプロジェクトにも入れるスキルは、決まった技術のスキルを、import でも、リンクでも、名前でも指さない", () => {
  const names = new RegExp(stacks.join("|"));
  const files = sideFiles.general.filter((path) => !isUnmoved(path));
  expect(files).toEqual(
    expect.arrayContaining(["skills/criteria/tests.md", "skills/working-rules/scripts/args.ts"]),
  );
  expect(files.flatMap((path) => linesWith(path, names))).toEqual([]);
});

it("決まった技術のスキルは、ほかのスキルを、import でも、リンクでも、名前でも指さない", () => {
  // audit と criteria は、ふつうの言葉でもあるので、スキルとして書いたものだけを見る
  const plain = general.filter((skill) => skill !== "audit" && skill !== "criteria");
  const names = new RegExp(
    `(?<![\\w-])(?:${plain.join("|")})(?![\\w-])|\`(?:audit|criteria)\`|\\bskills>?/`,
  );
  const named = sideFiles.stacks.flatMap((path) => linesWith(path, names));
  const outside = sideFiles.stacks.flatMap((path) => {
    const own = `${path.split("/", 2).join("/")}/`;
    return pointedAt(path)
      .filter((target) => !`${target}/`.startsWith(own))
      .map((target) => `${path}: ${target}`);
  });
  expect(sideFiles.stacks).toContain("stacks/stack-svelte-cloudflare/SKILL.md");
  expect([...named, ...outside]).toEqual([]);
});

// ほかのプロジェクトの決まりにしかない番号では、読む人が、その項目を見つけられない
it("決まった技術のスキルのページが挙げる項目は、どれも、2つの側の基準にある", () => {
  const criteria = [...filesIn("skills/criteria"), ...filesIn("stacks")].filter((path) =>
    path.includes("/criteria/"),
  );
  const known = new Set(criteria.flatMap((path) => readIn(path).split("\n").flatMap(numbersOf)));
  const wrong = filesIn("stacks")
    .filter((path) => path.endsWith(".md"))
    .flatMap((path) =>
      (readIn(path).match(/\b[A-Z]\d+\b/g) ?? [])
        // Cloudflare のものの名前
        .filter((name) => !["D1", "R2"].includes(name) && !known.has(name))
        .map((name) => `${path}: ${name}`),
    );
  expect(known).toContain("B37");
  expect(wrong).toEqual([]);
});

// what-to-read.ts が挙げない名前のページは、誰にも届かない
it("parts/ には、基準と、what-to-read.ts が挙げるページだけがある", () => {
  const wrong = filesIn("stacks")
    .filter((path) => path.includes("/parts/"))
    .filter((path) => {
      const [name = ""] = path.split("/parts/")[1]!.replace(".md", "").split("/");
      const isNamed = name === "work-issue" || name === "review-pr" || name.startsWith("audit");
      return name !== "criteria" && !(isNamed && general.includes(name));
    });
  expect(wrong).toEqual([]);
});

describe("両方が持つファイル", () => {
  // 読み込む相手のフォルダのほかは、同じ。そのテストは、どのプロジェクトにも入れる側だけが持つ
  const COPIES: [general: string, stack: string][] = [
    ...[
      "args",
      "default-branch",
      "failure",
      "files",
      "project",
      "read-settings",
      "shell",
      "temporary-worktree",
      "test/fake-shell",
      "test/project",
    ].map((name): [string, string] => [`working-rules/scripts/${name}.ts`, `${name}.ts`]),
    ["audit/scripts/why-not-connected.ts", "why-not-connected.ts"],
    ["audit/scripts/test/printed.ts", "test/printed.ts"],
    ["audit/scripts/test/repository.ts", "test/repository.ts"],
    // まだ移していないスクリプトが使う間だけ
    ["audit/scripts/print-list.ts", "print-list.ts"],
    ["audit/scripts/stack-settings.ts", "settings.ts"],
  ];
  const withoutFolders = (path: string) => readIn(path).replace(/from "\.[^"]*\//g, 'from "');

  it.each(COPIES)("%s は、決まった技術のスキルの %s と同じ", (one, other) => {
    expect(withoutFolders(`stacks/stack-svelte-cloudflare/scripts/${other}`)).toBe(
      withoutFolders(`skills/${one}`),
    );
  });
});

// 写した先で、本物のスクリプトを、ほかのプロジェクトの中で動かす
describe("スキルを入れたプロジェクトで、what-to-read.ts が出す項目", () => {
  // places は、.agents/ からのフォルダと、それを写すプロジェクトの中のフォルダ
  function printed(places: [from: string, to: string][]): string {
    const top = mkdtempSync(join(tmpdir(), "installed-"));
    onTestFinished(() => rmSync(top, { recursive: true, force: true }));
    mkdirSync(join(top, ".git"));
    for (const [from, to] of places) {
      cpSync(join(AGENTS, from), join(top, to), { recursive: true });
    }
    const script = "skills/review-pr/scripts/what-to-read.ts";
    const { status, stdout } = spawnSync(process.execPath, [script, "--viewpoint", "bugs"], {
      cwd: top,
      encoding: "utf8",
    });
    expect(status).toBe(0);
    return stdout;
  }
  const own = general.map((skill): [string, string] => [`skills/${skill}`, `skills/${skill}`]);

  it("決まった技術のスキルがなければ、どのプロジェクトにも入れるものだけ", () => {
    const text = printed(own);
    expect(text).toContain("\n- **B34**: ");
    expect(text).not.toContain("(Svelte)");
    expect(text).not.toContain("together with");
  });

  it.each(["stacks", "skills"])("決まった技術のスキルが %s/ にあれば、その項目とページも", (to) => {
    const text = printed([
      ...own,
      ...stacks.map((skill): [string, string] => [`stacks/${skill}`, `${to}/${skill}`]),
    ]);
    expect(text).toContain("\n- **B37** (Svelte): ");
    expect(text).toContain(`/${to}/stack-svelte-cloudflare/parts/audit-bugs/left-out.md together`);
  });
});

it("まだ移していないもののリストは、どれも、まだあるものを指す", () => {
  const files = filesIn("skills");
  expect(UNMOVED.filter((place) => !files.some((path) => place.test(path)))).toEqual([]);
});
