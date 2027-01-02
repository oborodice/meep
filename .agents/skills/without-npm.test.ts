import { expect, it } from "vitest";
import { filesIn, isUnmoved, readIn } from "../test/sides.ts";

// npm と、そのプロジェクトのファイル、ここの確かめのコマンドの名前(check・lint・format:check)
const NPM =
  /\b(?:npm|npx|node_modules|format:check)\b|\bpackage(?:-lock)?\.json\b|(["`])(?:check|lint)\1/;

// npm を使ってよいもの: 決まった技術の側にあるか、そちらへ移すもの(isUnmoved)と、ここに残る audit-sync
const mayUseNpm = (path: string) =>
  isUnmoved(`skills/${path}`) ||
  /^(?:audit-sync|criteria\/stack)\//.test(path) ||
  path === "audit-security/stack.md";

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

const files = filesIn("skills")
  .map((path) => path.replace("skills/", ""))
  .filter((path) => /\.(?:md|ts)$/.test(path) && !/\.test\.ts$|\/test\//.test(path));
const general = files.filter((path) => !mayUseNpm(path));
const read = (path: string) => readIn(`skills/${path}`);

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
  const stale = ALLOWED.filter(([file, words]) => read(file).search(words) === -1);
  expect(stale).toEqual([]);
});
