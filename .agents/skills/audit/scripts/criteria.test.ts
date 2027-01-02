import { join, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { startIn } from "../../working-rules/scripts/test/project.ts";
import { allViewpoints, readCriteria } from "./criteria.ts";

it("allViewpoints は、スキルにある観点と、あれば、プロジェクトのフォルダと、ほかのスキルの parts にあるものを返す", () => {
  startIn({});
  const without = allViewpoints([]);
  expect(without).toContain("bugs");
  expect(without).not.toContain("own");
  startIn({ ".agents/project/criteria/own.md": "", ".agents/project/criteria/bugs.md": "" });
  expect(allViewpoints()).toEqual([...without, "own"].toSorted());
  const top = startIn({ "parts/criteria/added.md": "", "parts/criteria/bugs.md": "" });
  expect(allViewpoints([join(top, "parts")])).toEqual([...without, "added"].toSorted());
});

describe("readCriteria", () => {
  // ほかのスキルが足すもの
  const ADDED = join(import.meta.dirname, "../../../added/parts");
  // files は、スキル criteria のフォルダか .agents/ からの道のりと、その中身
  const read = (files: Record<string, string>) =>
    readCriteria(
      "bugs",
      (path) => {
        const text =
          files[
            path
              .split(sep)
              .join("/")
              .replace(/^.*\/\.agents\/(?:skills\/criteria\/)?/, "")
          ];
        if (text === undefined) throw Object.assign(new Error("no such file"), { code: "ENOENT" });
        return text;
      },
      [ADDED],
    );

  it("題の後の文と、見出しごとの項目とその前の文を返す。項目のない見出しは入れない", () => {
    const { opening, sections } = read({
      "bugs.md":
        "# Title\n\nWords.\n\n| a |\n\n## Whole\n\n### Part\n\nHow, [there](../../docs/UI.md).\n\n- **A1**: a\n- **A2**: b\n\n## Next\n\n- c",
    });
    expect(opening).toEqual(["Words.", "| a |"]);
    expect([...sections]).toEqual([
      [
        "Part",
        { intro: ["How, [there](../../docs/UI.md)."], items: ["- **A1**: a", "- **A2**: b"] },
      ],
      ["Next", { intro: [], items: ["- c"] }],
    ]);
  });

  it("項目の下の、字下げした部分と続きの行は、その項目に入る", () => {
    const { sections } = read({
      "bugs.md":
        "## One\n\n- **B1**: any\n  - (browsers): page\n- **B2** (SQL): query\n  on two lines",
      "added/parts/criteria/bugs.md": "## One\n\n- **B1** (Svelte): tool",
    });
    expect(sections.get("One")?.items).toEqual([
      "- **B1**: any\n  - (browsers): page\n  - (Svelte): tool",
      "- **B2** (SQL): query\n  on two lines",
    ]);
  });

  it("1つのファイルに同じ見出しが2つあれば、初めのほうの項目を黙って落とさずに投げる", () => {
    const text = "## Same\n\n- a\n\n## Same\n\n- b";
    expect(() => read({ "bugs.md": text })).toThrow('two headings "Same"');
  });

  it("同じ見出しをつなぎ、同じ番号の部分を、1つの項目にまとめる", () => {
    const { opening, sections } = read({
      "bugs.md": "# Bugs\n\nWords.\n\n## One\n\nHow.\n\n- **B1**: any\n- **B2, B3**: b",
      "added/parts/criteria/bugs.md":
        "# Tools\n\nMore words.\n\n## Two\n\nWhy.\n\n- **B5** (Vite): c\n\n## One\n\n- **B4** (Vite): d\n- **B2, B6** (Vite): e\n- **B3** (Vite): f\n- **B1** (Svelte, CSS): tool",
      "project/criteria/bugs.md":
        "# Meep\n\n## One\n\nWhere.\n\n- **B2, B3**: more\n- **B1**: ours",
    });
    expect(opening).toEqual(["Words.", "More words."]);
    expect([...sections]).toEqual([
      [
        "One",
        {
          intro: ["How.", "Where."],
          items: [
            "- **B1**: any\n  - (Svelte, CSS): tool\n  - ours",
            "- **B2, B3**: b\n  - more",
            "- **B4** (Vite): d",
            "- **B2, B6** (Vite): e",
            "- **B3** (Vite): f",
          ],
        },
      ],
      ["Two", { intro: ["Why."], items: ["- **B5** (Vite): c"] }],
    ]);
  });

  it("下のフォルダのリンクを、criteria/ から始まるものにする。外と、同じ文書の中へのリンクは変えない", () => {
    const { sections } = read({
      "bugs.md": "# Bugs",
      "added/parts/criteria/bugs.md":
        "## One\n\n[i](../../../docs/UI.md)\n\n- **B1**: [a](../../../docs/UI.md#look), [d](#one), [b](../docs.md), [c](https://a.example/../b)",
    });
    expect(sections.get("One")?.intro).toEqual(["[i](../../docs/UI.md)"]);
    expect(sections.get("One")?.items).toEqual([
      "- **B1**: [a](../../docs/UI.md#look), [d](#one), [b](../../added/parts/docs.md), [c](https://a.example/../b)",
    ]);
  });

  it("プロジェクトだけのファイルのリンクも、criteria/ から始まるものにする", () => {
    const { sections } = read({
      "bugs.md": "# Bugs",
      "project/criteria/bugs.md":
        "## One\n\n- **B1**: [a](../../../docs/UI.md#look), [b](../../skills/audit/SKILL.md)",
    });
    expect(sections.get("One")?.items).toEqual([
      "- **B1**: [a](../../../docs/UI.md#look), [b](../../../.agents/skills/audit/SKILL.md)",
    ]);
  });

  it("プロジェクトだけのファイルがなければ、ほかの項目だけを返す", () => {
    const { sections } = read({
      "bugs.md": "# Bugs\n\n## One\n\n- **B1**: any",
      "added/parts/criteria/bugs.md": "# Tools\n\n## One\n\n- **B2** (Vite): tool",
    });
    expect(sections.get("One")?.items).toEqual(["- **B1**: any", "- **B2** (Vite): tool"]);
  });

  it("プロジェクトだけの観点は、そのファイルだけから読む", () => {
    const { opening, sections } = read({
      "project/criteria/bugs.md": "# Bugs\n\nWords.\n\n## One\n\n- **B1**: [a](../../skills/a.md)",
    });
    expect(opening).toEqual(["Words."]);
    expect(sections.get("One")?.items).toEqual(["- **B1**: [a](../../../.agents/skills/a.md)"]);
  });

  it("観点の名前が違えば、投げる", () => {
    expect(() => read({})).toThrow("no criteria for this viewpoint: bugs.md");
  });

  it("分けたファイルの道のりを渡されたら、一部だけを読まずに投げる", () => {
    const readFile = () => "## One\n\n- **B1**: a";
    expect(() => readCriteria("parts/bugs", readFile)).toThrow("not the name of a viewpoint");
  });

  it("下のフォルダのファイルが、あるのに読めなければ、黙って飛ばさずに投げる", () => {
    const readFile = (path: string) => {
      if (path.endsWith(join("project", "criteria", "bugs.md")))
        throw Object.assign(new Error("denied"), { code: "EACCES" });
      return "# Bugs";
    };
    expect(() => readCriteria("bugs", readFile)).toThrow("denied");
  });
});
