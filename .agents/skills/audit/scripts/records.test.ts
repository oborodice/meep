import { beforeEach, describe, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { main } from "./records.ts";

const OLD = "a".repeat(40);
const NEW = "b".repeat(40);
const record = (commit: string, viewpoints: string) =>
  `# Audit record: 2026-12-24\n\n- Commit: ${commit}\n- Viewpoints: ${viewpoints}\n`;

let next = 0;
const comment = (body: string, association = "MEMBER") => ({
  association,
  url: `https://example.com/${++next}`,
  body,
});
// gh は、コメントを1行に1つずつ出す
const fake = (...comments: ReturnType<typeof comment>[]) =>
  fakeShell([], { "gh api": comments.map((c) => JSON.stringify(c)).join("\n") });

const printed = (method: "log" | "error") => vi.mocked(console[method]).mock.calls.join("\n");

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("read", () => {
  it("記録を全部のページから読み、本文を場所と並べて出す", () => {
    const one = comment(record(OLD, "security (whole)"));
    const shell = fake(one);
    expect(main(["read"], shell)).toBe(0);
    expect(shell.ran).toEqual([expect.stringContaining("issues/178/comments --paginate")]);
    // 項目を取り違えると、どのコメントも信頼できない人のものに見え、記録がないと答えてしまう
    expect(shell.ran[0]).toContain("{association: .author_association, url: .html_url, body}");
    expect(printed("log")).toContain(`=== ${one.url}\n${one.body}`);
  });

  it("観点ごとに、それを見た最後の記録のコミットを出す。変わった所だけを見たものなら、全体を見た最後のものも", () => {
    const old = comment(record(OLD, "security (whole), bugs (whole)"));
    const latest = comment(record(NEW, `sync, bugs (changed since ${OLD})`));
    expect(main(["read", "security", "bugs", "docs"], fake(old, latest))).toBe(0);
    expect(printed("log")).toContain(
      [
        `security: last audited at ${OLD}, ${old.url}`,
        `bugs: last audited at ${NEW}, ${latest.url}`,
        `bugs: last audited whole at ${OLD}, ${old.url}`,
        "docs: no record to start from",
      ].join("\n"),
    );
  });

  it("かっこのない古い記録は、全体を見たものとする", () => {
    const first = comment(record("c".repeat(40), "sync (whole)"));
    const old = comment(record(OLD, "sync, bugs (whole)"));
    const latest = comment(record(NEW, `sync (changed since ${OLD}), docs (changed since ${OLD})`));
    expect(main(["read", "sync", "docs"], fake(first, old, latest))).toBe(0);
    expect(printed("log")).toContain(
      [
        `sync: last audited at ${NEW}, ${latest.url}`,
        `sync: last audited whole at ${OLD}, ${old.url}`,
        `docs: last audited at ${NEW}, ${latest.url}`,
        "docs: no record of a whole audit",
      ].join("\n"),
    );
  });

  it("選んだ項目だけを見た記録は、かっこの中にコンマがあっても、続きを見る起点にしない", () => {
    const old = comment(record(OLD, "sync (whole)"));
    const latest = comment(record(NEW, "docs (only W24, W44), sync (only N1, N2)"));
    expect(main(["read", "sync", "docs"], fake(old, latest))).toBe(0);
    expect(printed("log")).toContain(
      `sync: last audited at ${OLD}, ${old.url}\ndocs: no record to start from`,
    );
  });

  it("コメントが1つもなければ、どの観点にも記録がないと伝える", () => {
    expect(main(["read", "security"], fake())).toBe(0);
    expect(printed("log")).toBe("security: no record to start from");
  });

  it("GitHub の画面で直した記録(改行が CRLF)も読む", () => {
    const edited = comment(record(OLD, "security (whole)").replaceAll("\n", "\r\n"));
    expect(main(["read", "security"], fake(edited))).toBe(0);
    expect(printed("log")).toContain(`security: last audited at ${OLD}`);
  });

  it("ほかの人のコメントと、記録でないコメントは使わない", () => {
    const stranger = comment(record(NEW, "security (whole)"), "NONE");
    const talk = comment(`About this:\n${record(NEW, "security (whole)")}`);
    expect(main(["read", "security"], fake(stranger, talk))).toBe(0);
    expect(printed("log")).toBe("security: no record to start from");
  });

  it.each([
    ["コミットの行がない", "# Audit record: 2026-12-24\n\n- Viewpoints: security (whole)"],
    ["コミットが短い", record("0977ba216", "security (whole)")],
    ["観点の行がない", `# Audit record: 2026-12-24\n\n- Commit: ${NEW}`],
  ])("%s記録があれば、そう伝えて 1 で終わる", (_, body) => {
    const good = comment(record(OLD, "security (whole)"));
    const broken = comment(body);
    expect(main(["read", "security"], fake(good, broken))).toBe(1);
    expect(printed("log")).toContain(`security: last audited at ${OLD}`);
    expect(printed("error")).toContain(broken.url);
  });
});

describe("post", () => {
  const POST = "gh api repos/{owner}/{repo}/issues/178/comments -F body=@record.md --jq .html_url";

  it("次に読める記録なら、付けて、その場所を出す", () => {
    const shell = fakeShell([], { [POST]: "https://example.com/new" });
    expect(main(["post", "record.md"], shell, () => record(NEW, "security (whole)"))).toBe(0);
    expect(shell.ran).toEqual([POST]);
    expect(console.log).toHaveBeenCalledWith("https://example.com/new");
  });

  it("どこまで見たかを、観点ごとに書いてあれば、付ける", () => {
    const body = record(NEW, `security (whole), sync (changed since ${OLD}), docs (only W24, W44)`);
    expect(main(["post", "record.md"], fakeShell([]), () => body)).toBe(0);
  });

  it.each([
    ["初めの観点には書かずに", "sync, bugs (whole)", "sync"],
    ["1つのかっこに2つの観点をまとめて", "sync and bugs (whole)", "sync and bugs (whole)"],
    ["コンマで分けずに", "sync (whole); bugs (whole)", "sync (whole); bugs (whole)"],
    ["決まりと違う言葉で", "bugs (changes since then)", "bugs (changes since then)"],
  ])(
    "どこまで見たかが、%s書いてあれば、付けずに、その観点を出して 1 で終わる",
    (_, viewpoints, wrong) => {
      const shell = fakeShell([]);
      expect(main(["post", "record.md"], shell, () => record(NEW, viewpoints))).toBe(1);
      expect(shell.ran).toEqual([]);
      expect(printed("error")).toContain(`: ${wrong}`);
    },
  );

  it.each([
    ["初めの行が違う", `Record\n${record(NEW, "security (whole)")}`],
    ["要る行がない", "# Audit record: 2026-12-24"],
  ])("%sなら、付けずに、理由を出して 1 で終わる", (_, body) => {
    const shell = fakeShell([]);
    expect(main(["post", "record.md"], shell, () => body)).toBe(1);
    expect(shell.ran).toEqual([]);
    expect(printed("error")).toContain("record.md needs");
  });
});

it.each([
  ["何もない", []],
  ["付けるファイルがない", ["post"]],
  ["付けるファイルが2つある", ["post", "a.md", "b.md"]],
  ["知らない動きを頼む", ["security"]],
])("%sときは、何もせずに使い方を出す", (_, args) => {
  const shell = fakeShell([]);
  expect(main(args, shell)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
  expect(printed("error")).toContain("usage: node ");
});
