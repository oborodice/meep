import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readSource } from "./working-rules/scripts/files.ts";
import { readImports } from "./audit/scripts/code/imports.ts";
import { allViewpoints, readCriteria } from "./audit/scripts/criteria.ts";
import { numbersOf } from "./audit/scripts/item-numbers.ts";
import { checkSections } from "./work-issue/scripts/publish.ts";
import { LABELS } from "./working-rules/scripts/labels.ts";
import { readSettings, SETTING_NAMES } from "./working-rules/scripts/settings.ts";
import { PREPARE, worktreePath } from "./working-rules/scripts/worktree.ts";
import { worktreesIn } from "../../scripts/worktree.ts";
import * as stack from "../stacks/stack-svelte-cloudflare/scripts/settings.ts";
import { AGENTS, filesIn, readIn, skillsIn } from "../test/sides.ts";
import type { App } from "./audit-performance/scripts/app-file.ts";
import type { Tour } from "./audit-usability/scripts/tour.ts";
import * as measured from "../project/audit-performance/app.ts";
import type { Data } from "../project/audit-performance/scripts/large-data.ts";
import * as tour from "../project/audit-usability/tour.ts";

const root = new URL("../../", import.meta.url);
const stacks = skillsIn("stacks");
const skills = [...skillsIn("skills"), ...stacks];
// .agents/ からの、スキルのフォルダ
const placeOf = (skill: string) => `${stacks.includes(skill) ? "stacks" : "skills"}/${skill}`;

const read = (skill: string) => readIn(`${placeOf(skill)}/SKILL.md`);

it("どのスキルのフォルダも拾う", () => {
  expect(skills).toEqual(
    expect.arrayContaining(["audit", "work-issue", "stack-svelte-cloudflare"]),
  );
});

describe.each(skills)("スキル %s", (skill) => {
  // 名前が違うと、Agent Skills の決まりに合わず、読み込まない道具がある
  it("SKILL.md の name は、フォルダの名前と同じ", () => {
    expect(read(skill)).toMatch(new RegExp(`^---\\nname: ${skill}\\n`));
  });

  it("Claude Code が読む .claude/skills/ からも、同じスキルが見つかる", () => {
    const real = (path: string) => realpathSync(new URL(path, root));
    expect(real(`.claude/skills/${skill}`)).toBe(real(`.agents/${placeOf(skill)}`));
  });
});

// 文が道のりを決めつけると、スキルをほかの所に入れたプロジェクトで動かない
it("スキルの文と、スクリプトの言葉のコマンドは、スキルのスクリプトを <skills> から書く", () => {
  const files = ["skills", "stacks"]
    .flatMap(filesIn)
    .filter((path) => path.endsWith(".md") || (path.endsWith(".ts") && !path.endsWith(".test.ts")))
    .map((path) => [path, readIn(path)] as const);
  const fixed = files.filter(([, text]) => /\bnode \S*\.(?:claude|agents)\/skills\//.test(text));
  const right = files.filter(([, text]) => text.includes("node <skills>/")).map(([path]) => path);
  expect(right).toEqual(
    expect.arrayContaining(["skills/merge-pr/SKILL.md", "skills/merge-pr/scripts/merge.ts"]),
  );
  expect(fixed.map(([path]) => path)).toEqual([]);
});

describe("スクリプトが使うものの、working-rules の一覧", () => {
  const folder = new URL(".agents/skills/", root);
  const code = readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((path) => path.endsWith(".ts") && !path.endsWith(".test.ts"))
    .map((path) => readFileSync(new URL(path, folder), "utf8"))
    .join("\n");
  const allIn = (text: string, pattern: RegExp) =>
    [...text.matchAll(pattern)].map(([, found]) => found);
  const page = read("working-rules");

  // 一覧にないパッケージは、入れるかを先に聞けない。from は、スクリプトが書き出すファイルの import も拾う
  it("プロジェクトから読み込むパッケージと、動かす道具は、どれもある", () => {
    const names = allIn(
      code,
      /(?:\bfromProject(?:<[^;]*?>)?\(\s*|\bcommandOf\(|\bfrom )"([^."][^":]*)"/g,
    ).map((name) => name.replace("svelte/compiler", "svelte"));
    // スクリプトを通さずに、文のコマンドが動かすもの
    const commands = readdirSync(folder, { recursive: true, encoding: "utf8" })
      .filter((path) => path.endsWith(".md"))
      .flatMap((path) => allIn(readFileSync(new URL(path, folder), "utf8"), /`npx --no -- (\S+)/g));
    const listed = allIn(page, /^ {4}- (`[^:]*`):/gm).flatMap((line) => allIn(line, /`([^`]+)`/g));
    expect(new Set([...names, ...commands])).toEqual(new Set(listed));
  });

  // 一覧に書くまでもないもの: どの Unix にもあるコマンドと、smoke-test が自分の文で挙げる jq
  const UNLISTED = ["cp", "jq", "ln", "mkdir", "rm", "tar"];

  // npx 等でじかに動かすと、上のテストに見えない
  it("ほかに動かすコマンドは、PC にあるもので、どれもある", () => {
    const started = allIn(
      code,
      /(?:\.(?:read|run|attempt|succeeds)|(?<![.\w])(?:exec|spawn)\w*)\(\s*([^\s,()]+)(?=,|\()/g,
    );
    // command は、渡されたものをそのまま動かす口(shell.ts 等)。process.execPath は、今動いている Node.js
    const names = started.filter(
      (name) => !["commandOf", "command", "process.execPath"].includes(name),
    );
    const machine = /^- \*\*What a script needs of the machine\*\*.*$/m.exec(page)?.[0] ?? "";
    const known = [...allIn(machine, /`([a-z]+)`/g), ...UNLISTED];
    expect(new Set(names)).toEqual(new Set(known.map((name) => `"${name}"`)));
  });
});

// 監査はトークンを多く使い、issue を立てるため、エージェントが自分で始めないようにする
it.each(skills.filter((skill) => skill.startsWith("audit")))(
  "監査のスキル %s は、人だけが始められる",
  (skill) => {
    expect(read(skill)).toMatch(/^disable-model-invocation: true$/m);
  },
);

// 監査の専門家(audit-<観点>/)
const specialists = skills.filter((skill) => skill.startsWith("audit-"));

it("監査の入口(audit)は、ある専門家を全部挙げている", () => {
  // ここだけの観点は、プロジェクトのファイルが挙げる
  const pages = read("audit") + readFileSync(new URL(".agents/project/audit.md", root), "utf8");
  const listed = [...pages.matchAll(/^  - `([^`]+)`: /gm)].map(([, name]) => `audit-${name}`);
  expect(listed.toSorted()).toEqual(specialists.toSorted());
});

// 項目の番号の形をした、Cloudflare のものの名前
const CLOUDFLARE = ["D1", "R2"];

// 書く人もレビューも監査も読む、詳しい決まり。観点ごとに1つか、分けてあれば3つまでのファイル
const general = new URL(".agents/skills/criteria/", root);
// Meep だけのもの。スキルと一緒に配られないよう、その外にある。sync のように、ここだけの観点もある
const own = new URL(".agents/project/criteria/", root);
const viewpoints = specialists.map((skill) => skill.replace("audit-", ""));

const markdownIn = (folder: URL) =>
  readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((path) => path.endsWith(".md"))
    .map((path) => path.split(sep).join("/"));
const generalFiles = markdownIn(general).filter((path) => path !== "SKILL.md");
const stackFiles = filesIn("stacks").filter((path) => /\/parts\/criteria\/.*\.md$/.test(path));
// 基準のファイル。project/ で始まるのは own のもの、stacks/ で始まるのは決まった技術のもの、ほかは general のもの
const criteriaFiles = [
  ...generalFiles,
  ...stackFiles,
  ...markdownIn(own).map((path) => `project/${path}`),
];
const urlOf = (path: string) =>
  /^(?:project|stacks)\//.test(path)
    ? new URL(path.replace(/^project\//, "project/criteria/"), new URL(".agents/", root))
    : new URL(path, general);
const itemsIn = (path: string) =>
  readFileSync(urlOf(path), "utf8")
    .split("\n")
    .filter((line) => line.startsWith("- "));
const filesOf = (viewpoint: string) =>
  criteriaFiles.filter((path) => path.split("/").at(-1) === `${viewpoint}.md`);

// 観点の名前でないファイルの項目は、誰にも届かない(つながないフォルダにあるものは、下のテストが落とす)
it("基準は、専門家ごとに1つずつあり、分けたファイルも、専門家の名前を持つ", () => {
  // 書く人とレビューする人に出す見出しは、ここに並ぶ観点のもの
  expect(allViewpoints()).toEqual(viewpoints);
  const known = viewpoints.flatMap(filesOf);
  expect(criteriaFiles.filter((path) => !known.includes(path))).toEqual([]);
});

// ほかのフォルダに置いたファイルは、つながれず、誰にも届かない
it("基準は、スキルと、決まった技術のスキルの parts/criteria/ と、.agents/project/criteria/ の、すぐ下だけにある", () => {
  const wrong = [
    ...generalFiles.filter((path) => !/^[a-z]+\.md$/.test(path)),
    ...stackFiles.filter((path) => !/^stacks\/[^/]+\/parts\/criteria\/[a-z]+\.md$/.test(path)),
    ...markdownIn(own).filter((path) => !/^[a-z]+\.md$/.test(path)),
  ];
  expect(wrong).toEqual([]);
});

// Meep と、その持ち主と、そこに書くもの(メモ)と、ここに残る監査の名前
const MEEP = /meep|oborodice|\bmemos?\b|audit-sync/i;

// Meep の名前や、ここに残るものへのリンクがあると、スキルを入れたほかのプロジェクトで、意味が通らないか、リンクが切れる
function boundToMeep(page: URL): string[] {
  // states.md は、Meep の画面の一覧
  const isBound = (line: string) => MEEP.test(line) || line.includes("states.md");
  const text = readFileSync(page, "utf8");
  const outside = [...text.matchAll(/\]\((?!#|\w+:)([^)]+)\)/g)]
    .map(([, target]) => target)
    .filter((target) => !/\/\.agents\/(?:skills|stacks)\//.test(new URL(target, page).pathname));
  return [...outside, ...text.split("\n").filter(isBound)];
}

it("スキルにある基準は、Meep の名前も、ここに残るものへのリンクも持たない", () => {
  const wrong = [...generalFiles, ...stackFiles, "SKILL.md"].flatMap((path) =>
    boundToMeep(urlOf(path)).map((found) => `${path}: ${found}`),
  );
  expect(stackFiles).not.toEqual([]);
  expect(wrong).toEqual([]);
});

// ほかのプロジェクトにも入れるスキル。足したスキルも、ここだけのものと決めるまで、入る。基準(criteria と parts/criteria/)は上で見た
const moving = skills.filter((skill) => !["audit-sync", "criteria"].includes(skill));

describe.each(moving)("ほかのプロジェクトにも入れるスキル %s", (skill) => {
  const folder = new URL(`.agents/${placeOf(skill)}/`, root);
  const pages = markdownIn(folder).filter((path) => !path.startsWith("parts/criteria/"));

  it("Meep の名前も、ここに残るものへのリンクも、ここのファイルや issue の名前も持たない", () => {
    // どのプロジェクトにもありうる名前。後の4つは、GitHub が決めているもの
    const common =
      /^(?:[A-Z]+\.md|package(?:-lock)?\.json|tsconfig\.json|pull_request_template\.md|\.github\/ISSUE_TEMPLATE|\.github\/workflows|VULNERABILITY_REPORT\.yml)$/;
    const files = execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8" })
      .split("\n")
      .filter((path) => path !== "" && !/^\.(?:agents|claude)\//.test(path));
    // break-check のように、拡張子なしで呼ぶスクリプトもある。- のない名前は、ふつうの言葉と区別できない
    const commands = files.flatMap((path) => /^scripts\/(\w+(?:-\w+)+)\.ts$/.exec(path)?.[1] ?? []);
    const folders = files.map((path) => dirname(path)).filter((path) => path.includes("/"));
    const names = files.map((path) => basename(path));
    const here = new Set([...files, ...names, ...folders, ...commands]);
    // git が持たないもの(.dev.vars、.vitest/、.cloudflare/、app.config.local.ts)は、上では拾えない
    const other =
      /^(?:#\d+|(?:docs|src)\/.+|(?:\.(?:dev\.vars|vitest\b|cloudflare\b)|app\.config\.local\b).*)$/;
    const wrong = pages.flatMap((path) => {
      const page = new URL(path, folder);
      const words = readFileSync(page, "utf8").match(/[\w./#<>-]*[\w>]/g) ?? [];
      const named = words.filter(
        (word) => (here.has(word) && !common.test(word)) || other.test(word),
      );
      return [...boundToMeep(page), ...named].map((found) => `${path}: ${found}`);
    });
    expect(pages).toContain("SKILL.md");
    expect(wrong).toEqual([]);
  });
});

// スクリプトも、プロジェクトのスクリプトと、import でも道のりでも互いに指さないスキル。ここに残る audit-sync のほかの、どれも
const FREED_SCRIPTS = skills.filter(
  (skill) => skill !== "audit-sync" && existsSync(join(AGENTS, placeOf(skill), "scripts")),
);

describe.each(FREED_SCRIPTS)("スキル %s のスクリプト", (skill) => {
  // 道のりは、どれも .agents/ から
  const files = filesIn(`${placeOf(skill)}/scripts`).filter((path) => path.endsWith(".ts"));
  const isForTests = (path: string) => /\.test\.ts$|\/test\//.test(path);

  // import でたどれるファイル(監査のスキルにあるものも)と、そこにある、スキルの外への import
  const reached = new Set(files);
  const outside: string[] = [];
  // name が空なのは、スキルの外のファイル。パッケージの型だけのものは、動かすときに消え、中身は、動かしたプロジェクトから読む
  const isAllowed = (name: string, types: boolean) =>
    name !== "" && (types || /^node:|^vitest$/.test(name));
  for (const path of reached) {
    for (const { file, package: name = "", types } of readImports([path], readIn)) {
      if (file !== undefined && /^(?:skills|stacks)\//.test(file)) reached.add(file);
      else if (!isAllowed(name, types)) outside.push(`${path}: ${file ?? name}`);
    }
  }

  it("import でたどれるのは、スキルのファイルと、Node.js と、テストの道具だけ", () => {
    // 画面で動く関数のテストは、本物のブラウザを使う
    const browser = (found: string) => found.endsWith(".browser.test.ts: playwright");
    expect(files).not.toEqual([]);
    expect(outside.filter((found) => !browser(found))).toEqual([]);
  });

  // テストは、例として道のりを書く
  it("プロジェクトの名前も、ここのスクリプトや文書の道のりも、文に持たない", () => {
    const listed = execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8" });
    // ここの一番上のフォルダ(src 等)。どのプロジェクトにもありうる、. で始まるものは除く
    const folders = new Set([...listed.matchAll(/^(\w+)\//gm)].map(([, name]) => name));
    // 例の issue の番号(#12)は、2桁まで
    const bound = new RegExp(
      `${MEEP.source}|#\\d{3,}\\b|(?<![\\w/>-])(?:${[...folders].join("|")})/[\\w-]`,
      "i",
    );
    expect([...folders]).toEqual(expect.arrayContaining(["docs", "scripts"]));
    const wrong = [...reached]
      .filter((file) => !isForTests(file))
      .flatMap((file) =>
        readIn(file)
          .split("\n")
          .filter((line) => bound.test(line))
          .map((line) => `${file}: ${line}`),
      );
    expect(wrong).toEqual([]);
  });

  // ないと、package.json に "type": "commonjs" のあるプロジェクト(npm init が書く)の中で、動かない
  it("package.json が、どのプロジェクトの中でも、モジュールとして読ませる", () => {
    const folders = new Set([...reached].map((file) => file.split("/", 3).join("/")));
    for (const each of folders) {
      const text = readIn(`${each}/package.json`);
      expect(JSON.parse(text)).toEqual({ type: "module" });
    }
  });
});

it("プロジェクトのコードと設定は、ほかのプロジェクトにも入れるスキルのスクリプトを、import でも道のりでも指さない", () => {
  const files = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" })
    .split("\0")
    .filter((path) => /\.(?:[jt]s|svelte|json|ya?ml|toml)$/.test(path))
    .filter((path) => !/^\.agents\/(?!project\/)/.test(path) && existsSync(new URL(path, root)));
  const pointing = new RegExp(`(?:skills>?|stacks)/(?:${FREED_SCRIPTS.join("|")})/`);
  expect(files).toEqual(expect.arrayContaining(["scripts/deploy.ts", ".github/workflows/ci.yml"]));
  expect(files.filter((path) => pointing.test(readFileSync(new URL(path, root), "utf8")))).toEqual(
    [],
  );
});

// ほかのスキルは、ここの外に入ることがある。監査のうち、ここに残る audit-sync も、ここだけのスクリプトも、それなしで動くように
it("ここに残るスクリプトは、ほかのスキルのものを、import でも道のりでも指さない", () => {
  const staying = ["project", "skills/audit-sync"].flatMap((place) => {
    const folder = fileURLToPath(new URL(`.agents/${place}/`, root));
    return readdirSync(folder, { recursive: true, encoding: "utf8" })
      .filter((path) => path.endsWith(".ts"))
      .map((path) => join(folder, path));
  });
  const own = join(AGENTS, "skills/audit-sync/");
  const pointing = staying.flatMap((file) => {
    const code = readFileSync(file, "utf8");
    // import も、文の中の相対の道のりも。文では、そのファイルのフォルダから
    const relatives = (code.match(/\.\.?\/[\w./-]+\.ts\b/g) ?? [])
      .map((target) => join(dirname(file), target))
      .map((path) => relative(AGENTS, path).split(sep).join("/"))
      .filter((path) => /^(?:skills|stacks)\//.test(path));
    const named = code.match(/\b(?:skills>?|stacks)\/[\w-]+\/[\w./-]*/g) ?? [];
    // audit-sync のスクリプトどうしは、指してよい
    const isOwn = (found: string) => file.startsWith(own) && /^skills>?\/audit-sync\//.test(found);
    const wrong = [...relatives, ...named].filter((found) => !isOwn(found));
    return wrong.map((found) => `${relative(AGENTS, file)}: ${found}`);
  });
  expect(staying.map((file) => basename(file))).toEqual(
    expect.arrayContaining(["app.ts", "random-operations.ts"]),
  );
  expect(pointing).toEqual([]);
});

// スキルは、ここのファイルを名前で指せないので、ずれたら、ここで分かるようにする
it("スキルとプロジェクトの両方にある値は、そろっている", () => {
  const text = (path: string) => readFileSync(new URL(path, root), "utf8");
  const { requiredChecks = [] } = readSettings();
  const jobs = [...text(".github/workflows/ci.yml").matchAll(/^  ([\w-]+):$/gm)].map(
    ([, job]) => job,
  );
  expect(jobs).toEqual(expect.arrayContaining(requiredChecks));
  expect(requiredChecks).not.toEqual([]);
  // リリースノートは、ラベルで分かれる
  const grouped = [...text(".github/release.yml").matchAll(/labels: \[(\w+)\]/g)].map(
    ([, name]) => name,
  );
  expect(grouped).toEqual(expect.arrayContaining([...LABELS]));
  // 名前がずれると、新しい worktree に何も用意されない
  expect(existsSync(new URL(PREPARE, root))).toBe(true);
  // 開発サーバの見張りから外すフォルダに、スキルが worktree を作る
  expect(dirname(worktreePath("/repo", "a"))).toBe(worktreesIn("/repo"));
});

it("working-rules は、プロジェクトが決められる値を、どれも挙げている", () => {
  const [, section = ""] = read("working-rules").split(/^## (?=What a project sets)/m);
  const listed = [...section.split(/^## /m)[0]!.matchAll(/^- `(\w+)`, /gm)].map(([, name]) => name);
  expect(listed.toSorted()).toEqual(SETTING_NAMES.toSorted());
});

it("決まった技術のスキルも、自分の値をどれも挙げ、ここの設定から読める", () => {
  const listed = [...read("stack-svelte-cloudflare").matchAll(/^- `(\w+)`, /gm)];
  expect(listed.map(([, name]) => name).toSorted()).toEqual(stack.SETTING_NAMES.toSorted());
  // オブジェクトの名前を書き間違えると、どのスクリプトも、ないものとして進む
  expect(stack.readSettings()).toHaveProperty("features");
});

// プロジェクトのファイルは、スキルの型を読み込めないため、形が合うことは、ここの型の確かめが見る
it("監査に渡すプロジェクトのファイルは、スキルが求める形をしている", () => {
  const handed: Tour<(typeof tour.states)[number]> = tour;
  const app: App<Data> = measured;
  expect(app.few).toBeLessThan(app.many);
  expect(existsSync(new URL(app.usageTest.counts, root))).toBe(true);
  expect(handed.states.map(({ name }) => name)).toEqual(
    expect.arrayContaining(["sign-in", "memos"]),
  );
});

// publish.ts は、PR の本文を、この形と比べる
it("ここの PR の形は、書かないままなら止まり、どの節も書けば通る", () => {
  const template = readFileSync(new URL(".github/pull_request_template.md", root), "utf8");
  expect(() => checkSections(template, [template])).toThrow(
    'under "## What changed", "## Decisions", "## Checked", "## Left";',
  );
  const filled = template.replaceAll(/<!--.*?-->/gs, "Nothing");
  expect(() => checkSections(filled, [template])).not.toThrow();
});

// 名前がスキルと違うか、スキルの初めの文が読ませていないと、読まれないまま残る
it("ここだけの決まりのファイルは、同じ名前のスキルかそのページが、初めに読ませている", () => {
  // 基準は、スクリプトがつないで出す
  const files = markdownIn(new URL(".agents/project/", root)).filter(
    (path) => !path.startsWith("criteria/"),
  );
  expect(files).toEqual(expect.arrayContaining(["work-issue.md", "audit/running-the-app.md"]));
  const unread = files.filter((file) => {
    const page = file.includes("/") ? file : file.replace(".md", "/SKILL.md");
    const url = new URL(`.agents/skills/${page}`, root);
    // まるごとここだけのページは、スキルの側にない。スキルが読ませる、ここだけの決まりのファイルがリンクする
    if (file.includes("/") && !existsSync(url)) {
      const linking = new URL(`.agents/project/${dirname(file)}.md`, root);
      return !readFileSync(linking, "utf8").includes(`](${file})`);
    }
    // 題と、その下の初めの段落
    const start = existsSync(url)
      ? readFileSync(url, "utf8").split(/^# /m)[1]?.split("\n\n")[1]
      : "";
    return !start?.includes(`\`.agents/project/${file}\``);
  });
  expect(unread).toEqual([]);
});

// ほかのスキルや AGENTS.md は、SKILL.md を通らずに、これらのページへ直にリンクする
it("working-rules のどのページも、監査の共通の決まりも、初めに、ここだけの決まりのファイルを読ませている", () => {
  // 形(working-rules/templates/)は、書き写すもので、読む決まりではない
  const pages = markdownIn(new URL(".agents/skills/", root)).filter((path) =>
    /^(?:working-rules\/[^/]+|audit\/common)\.md$/.test(path),
  );
  const silent = pages.filter((path) => {
    const [start] = readFileSync(new URL(`.agents/skills/${path}`, root), "utf8").split(/^## /m);
    return !start?.includes(`\`.agents/project/${dirname(path)}.md\``);
  });
  expect(pages).toEqual(expect.arrayContaining(["working-rules/records.md", "audit/common.md"]));
  expect(silent).toEqual([]);
});

// 書く人とレビューは、同じスクリプトが並べる見出しから選ぶ
it.each([
  ["work-issue", "node <skills>/review-pr/scripts/what-to-read.ts --headings`"],
  ["review-pr", "node <skills>/review-pr/scripts/what-to-read.ts`"],
])("スキル %s は、基準から項目を選ぶスクリプトを動かす", (skill, command) => {
  expect(read(skill)).toContain(command);
});

it.each(viewpoints)("監査の専門家 %s は、その基準を読む", (viewpoint) => {
  for (const path of filesOf(viewpoint)) {
    // ほかのプロジェクトにも入れるスキルからは、ここだけの部分にも、ほかのスキルの部分にもつなげない。下のコマンドが、つないで出す
    if (/^(?:project|stacks)\//.test(path) && filesOf(viewpoint).length > 1) continue;
    expect(read(`audit-${viewpoint}`)).toContain(
      path.startsWith("project/")
        ? `](../../project/criteria/${viewpoint}.md)`
        : `](../criteria/${path})`,
    );
  }
  // 分けてあれば、1つのファイルを開いても、一部しか見えない
  if (filesOf(viewpoint).length > 1) {
    expect(read(`audit-${viewpoint}`)).toContain(
      `node <skills>/review-pr/scripts/what-to-read.ts --viewpoint ${viewpoint}\``,
    );
  }
});

// 基準のほかのスキルだけにある決まりは、書く人にもレビューにも届かない。left-out.md の番号は、決まりにしなかったもの
it("基準のほかのスキルの文書と、基準の入口は、番号の付いた決まりを持たない", () => {
  const pages = ["skills", "stacks", "project"]
    .flatMap((place) =>
      markdownIn(new URL(`.agents/${place}/`, root)).map((path) => `${place}/${path}`),
    )
    .filter(
      (path) =>
        (path === "skills/criteria/SKILL.md" || !path.includes("/criteria/")) &&
        !path.endsWith("/left-out.md"),
    );
  const numbered = pages.flatMap((path) =>
    readFileSync(new URL(`.agents/${path}`, root), "utf8")
      .split("\n")
      .filter((line) => numbersOf(line.trimStart()).some((number) => !CLOUDFLARE.includes(number)))
      .map((line) => `${path}: ${line}`),
  );
  expect(pages).toEqual(
    expect.arrayContaining(["skills/work-issue/SKILL.md", "project/audit-bugs.md"]),
  );
  expect(numbered).toEqual([]);
});

// what-to-read.ts は、項目のない見出しを出さない。そこにある文は、書く人にもレビューにも届かない。
// 項目より後の、項目でない行は、すぐ上の項目の続きになる
it("基準の文は、どれも、題のすぐ下か、項目のある見出しの下の、項目より前にある", () => {
  const misplaced = criteriaFiles.flatMap((path) =>
    readFileSync(urlOf(path), "utf8")
      .split(/^#+ /m)
      // 初めの見出しの前(空)と、題
      .slice(2)
      .map((part) => part.split("\n").filter((line) => line !== ""))
      .flatMap(([heading, ...lines]) => {
        const first = lines.findIndex((line) => line.startsWith("- "));
        const after = first === -1 ? lines : lines.slice(first);
        return (
          after
            // 「  - (browsers): …」は、すぐ上の項目の部分
            .filter((line) => !/^(?: {2}- \(|- )/.test(line))
            .map((line) => `${path}: ${heading}: ${line}`)
        );
      }),
  );
  expect(criteriaFiles).toContain("tests.md");
  expect(misplaced).toEqual([]);
});

// つないだものでは、名前のない部分が、何についての決まりか分からず、読み違えられる。ほかの部分のない、ここだけの観点には要らない
it.each([
  ["stacks", "道具", /^- \*\*[^*]+\*\* \((?![^()]*\bMeep\b)[^()]+\): /],
  ["project", "Meep", /^- \*\*[^*]+\*\* \(Meep\): /],
])("基準の %s/ の項目は、どれも、番号の後の括弧に、%s の名前がある", (folder, _, named) => {
  const items = criteriaFiles
    .filter(
      (path) => path.startsWith(`${folder}/`) && generalFiles.includes(path.replace(/^.*\//, "")),
    )
    .flatMap(itemsIn);
  expect(items).not.toEqual([]);
  expect(items.filter((item) => !named.test(item))).toEqual([]);
});

// 括弧の印は、その技術のある所だけで守ることを言う。多くのプロジェクトにある標準の技術と、スキルが要る GitHub だけで、製品や道具の名前は書かない
it("どのプロジェクトにも入れる基準の印は、どれも、多くのプロジェクトにある技術の名前", () => {
  const MARKS = [
    "browsers",
    "HTTP",
    "HTML",
    "CSS",
    "PWA",
    "Service Worker",
    "IndexedDB",
    "SQL",
    "GitHub",
    "GitHub Actions",
  ];
  // security のこの項目の括弧は、どこから取ったかか、何についてか
  const SOURCES = ["M1", "M2", "M4", "M5", "M6", "M7", "M8", "M15"];
  const marked = generalFiles.flatMap((path) =>
    [
      ...readFileSync(urlOf(path), "utf8").matchAll(
        /^(?: {2}- |- \*\*([^*]+)\*\* )\(([^)]+)\): .*$/gm,
      ),
    ]
      .filter(([, number]) => path !== "security.md" || !SOURCES.includes(number ?? ""))
      .map(([, number = "(part)", mark]) => `${path} ${number}: ${mark}`),
  );
  expect(marked).toContain("security.md 3.4.3: browsers");
  const wrong = marked.filter(
    (each) =>
      !each
        .split(": ")[1]!
        .split(", ")
        .every((name) => MARKS.includes(name)),
  );
  expect(wrong).toEqual([]);
});

// 番号の後のほかにある印は、効かない: 書く人とレビューする人も、その項目を読むことになる。分かれている項目では、初めの部分だけに付ける
it("監査だけの印は、どれも、わけを持ち、つないだ項目の番号のすぐ後にある", () => {
  const items = viewpoints.flatMap((viewpoint) =>
    [...readCriteria(viewpoint, readSource).sections.values()].flatMap((section) => section.items),
  );
  // ` の後にあるのは、印の書き方を言う文
  const marked = items.filter((item) => /(?<!`)\[audit/.test(item));
  expect(marked).not.toEqual([]);
  const right = /^- \*\*[^*]+\*\*(?: \([^)]+\))?: \[audit: [^\]]+\] (?![^]*(?<!`)\[audit)/;
  expect(marked.filter((item) => !right.test(item))).toEqual([]);
});

describe.each(viewpoints)("基準 %s", (viewpoint) => {
  // 番号で始まらない行は、行のまま残し、下で落とす
  const numbersIn = (lines: string[]) =>
    lines.flatMap(
      (line) => /^- \*\*([\w.]+(?:, [\w.]+)*)\*\*/.exec(line)?.[1].split(", ") ?? [line],
    );
  const whole = [...readCriteria(viewpoint, readSource).sections.values()].flatMap(
    ({ items }) => items,
  );
  const paths = filesOf(viewpoint);

  // 番号は、分けたファイルどうしでは同じでよく、つないだものでは1つになる(見出しが違えば、2つ残る)。
  // 下のフォルダのファイルの中で2つあると、つなぐときに1つになって見えないため、つなぐ前にも見る
  it.each([
    ...paths.filter((path) => path.includes("/")).map((path) => [path, itemsIn(path)] as const),
    ["つないだもの", whole] as const,
  ])("%s の、どの項目も番号で始まり、同じ番号は2つない", (_, lines) => {
    const numbers = numbersIn(lines);
    expect(numbers.filter((number) => !/^(?:\d+(?:\.\d+)+|[A-Z]\d+)$/.test(number))).toEqual([]);
    expect(numbers.filter((number, i) => numbers.indexOf(number) !== i)).toEqual([]);
  });

  it("どのファイルのどの項目の文も、つないだものにある", () => {
    const text = whole.join("\n");
    // リンクは、つなぐときに書き換わる
    const parts = paths
      .flatMap((path) => readFileSync(urlOf(path), "utf8").match(/^ *- .*$/gm) ?? [])
      .flatMap((line) => line.replace(/^(?: {2}- |- \*\*.*?\*\*:? *)/, "").split(/\]\([^)]*\)/));
    expect(parts.filter((part) => !text.includes(part))).toEqual([]);
  });

  it("基準と、その専門家の文書が挙げる項目は、どれも基準にある", () => {
    const own = new Set(numbersIn(whole).filter((number) => /^[A-Z]/.test(number)));
    const letters = new Set([...own].map((number) => number[0]));
    const pages = [".agents/skills/", ".agents/stacks/", ".agents/project/"].flatMap((place) => {
      const folder = new URL(place, root);
      return markdownIn(folder)
        .filter((path) => new RegExp(`(?:^|/parts/)audit-${viewpoint}(?:/|\\.md$)`).test(path))
        .map((path) => new URL(path, folder));
    });
    const mentioned = [...paths.map(urlOf), ...pages]
      .flatMap((page) => readFileSync(page, "utf8").match(/\b[A-Z]\d+\b/g) ?? [])
      .filter((number) => letters.has(number[0] ?? "") && !CLOUDFLARE.includes(number));
    expect(mentioned.filter((number) => !own.has(number))).toEqual([]);
  });
});
