import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import { expect, it } from "vitest";

// npm と、そのプロジェクトのファイル、ここの確かめのコマンドの名前(check・lint・format:check)
const NPM =
  /\b(?:npm|npx|node_modules|format:check)\b|\bpackage(?:-lock)?\.json\b|(["`])(?:check|lint)\1/;

// 技術の決まったプロジェクトでだけ役に立つもの(Svelte・Vite・Cloudflare・npm 等)と、ここに残る audit-sync。npm を使ってよい
const STACK = [
  /^audit-sync\//,
  /^criteria\/stack\//,
  /^audit\/running-the-app\.md$/,
  /^audit\/scripts\/(?:app|code)\//,
  /^audit-(?:accessibility|performance|refactoring|tests|usability)\/scripts\//,
  /^audit-architecture\/scripts\/(?:dependencies|lint-gaps)\.ts$/,
  /^audit-security\/scripts\/build-contents\.ts$/,
  /^audit-security\/stack\.md$/,
];

// ほかに npm を書いてよい所と、その言葉
const ALLOWED: [file: string, text: RegExp][] = [
  // 探さない、ロックファイルの一覧
  ["audit-docs/scripts/unknown-names.ts", /package-lock\\\.json/],
  // いくつかの言語の道具を並べた例
  ["audit-security/SKILL.md", /`npm ci --ignore-scripts`|`npm audit`/g],
  // いくつかの言語のファイルを並べた例
  ["criteria/operations.md", /`package\.json`/],
  // いくつかの言語のコマンドを並べた例
  ["working-rules/SKILL.md", /`npm run lint`/],
  // 技術の決まったスクリプトが、PC とプロジェクトに求めるもの
  [
    "working-rules/SKILL.md",
    /^ *- (?:\*\*What a script needs of the machine|`package\.json`|Tools of the project's own choice).*$/gm,
  ],
  // スキルのスクリプトを、Node.js にモジュールとして読ませる
  ["working-rules/where-rules-go.md", /`package\.json` in a folder `scripts\/`/],
  // 技術の決まったスクリプトと since-releases.ts(YAML)が、プロジェクトのパッケージを読み込む口
  ["working-rules/scripts/project.ts", /\bnp[mx]\b|\bpackage\.json\b|\bnode_modules\b/g],
];

const folder = import.meta.dirname;
const files = readdirSync(folder, { recursive: true, encoding: "utf8" })
  .map((path) => path.split(sep).join("/"))
  .filter((path) => /\.(?:md|ts)$/.test(path) && !/\.test\.ts$|\/test\//.test(path));
const general = files.filter((path) => !STACK.some((place) => place.test(path)));
const read = (path: string) => readFileSync(join(folder, path), "utf8");

// npm を使わないプロジェクト(Python・Go・Rust 等)でも、同じように役に立つように
it("どのプロジェクトにも入れるスクリプトと文は、npm も、ここのコマンドの名前も、当てにしない", () => {
  const wrong = general.flatMap((path) => {
    const allowed = ALLOWED.filter(([file]) => file === path);
    const text = allowed.reduce((left, [, words]) => left.replace(words, ""), read(path));
    return text
      .split("\n")
      .filter((line) => NPM.test(line))
      .map((line) => `${path}: ${line}`);
  });
  expect(general).toEqual(
    expect.arrayContaining(["work-issue/SKILL.md", "working-rules/scripts/worktree.ts"]),
  );
  expect(wrong).toEqual([]);
});

it("許した所には、どれもまだその言葉がある", () => {
  const needed = files.filter((path) => NPM.test(read(path)));
  expect(STACK.filter((place) => !needed.some((path) => place.test(path)))).toEqual([]);
  const stale = ALLOWED.filter(([file, words]) => read(file).search(words) === -1);
  expect(stale).toEqual([]);
});
