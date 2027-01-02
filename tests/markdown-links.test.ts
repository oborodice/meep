import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

// git が持つ Markdown。glob で探すと、ドットフォルダ(.agents/)の文書を飛ばしてしまう
const files = execFileSync("git", ["ls-files", "*.md"], { encoding: "utf8" }).trim().split("\n");

const read = (path: string) => readFileSync(path, "utf8");

// 見出しの行き先。GitHub と同じく、小文字にし、文字・数字・空白・-・_ のほかを消し、空白を - にする。
// 同じ見出しが2つ目に付く -1 等は、まだどの文書にもないため扱わない(リンクすれば、ここで失敗する)
const anchorsOf = (markdown: string) =>
  new Set(
    [...markdown.matchAll(/^#{1,6} (.+)$/gm)].map(([, heading]) =>
      (heading ?? "")
        .trim()
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N} _-]/gu, "")
        .replaceAll(" ", "-"),
    ),
  );

// 相対リンク(https: 等の外へのリンクを除く)。コードブロックの中も拾う: skill が書き写させる本文にもリンクがあるため
const linksOf = (markdown: string) =>
  [...markdown.matchAll(/\]\(([^)\s]+)\)/g)]
    .map(([, link]) => link ?? "")
    .filter((link) => !/^[a-z]+:/.test(link));

// 行き先のファイル、または見出しがないリンク
function brokenLinks(file: string): string[] {
  return linksOf(read(file)).filter((link) => {
    const [path = "", anchor] = link.split("#");
    const target = path === "" ? file : join(dirname(file), path);
    if (!existsSync(target)) return true;
    return anchor !== undefined && target.endsWith(".md") && !anchorsOf(read(target)).has(anchor);
  });
}

describe("Markdown の相対リンク", () => {
  it("ドットフォルダの文書のリンクも拾う", () => {
    expect(files).toContain(".agents/project/work-issue.md");
    expect(linksOf(read(".agents/project/work-issue.md"))).toContain("../../AGENTS.md#documents");
  });

  it.each(files)("%s のリンクは、どれも行き先のファイルと見出しがある", (file) => {
    expect(brokenLinks(file)).toEqual([]);
  });

  // 道具や GitHub、スキル(.agents/project/ と、ほかのスキルの parts/ のもの)が名前で開くものを除く。どこからもリンクのない文書は、読むべき人もエージェントも見つけられない
  const byName =
    /(?:^|\/)(?:README|AGENTS|CLAUDE|SKILL)\.md$|^\.agents\/(?:project\/[^/]+$|stacks\/[^/]+\/parts\/)/;
  const linked = files.filter((file) => !byName.test(file));
  it.each(linked)("%s へは、ほかの文書からリンクがある", (file) => {
    const from = files.filter(
      (other) =>
        other !== file &&
        linksOf(read(other)).some(
          (link) => join(dirname(other), link.split("#")[0] ?? "") === file,
        ),
    );
    expect(from).not.toEqual([]);
  });
});
