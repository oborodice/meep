import { execFileSync } from "node:child_process";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { main } from "./records.ts";

const OLD = "a".repeat(40);
const NEW = "b".repeat(40);
const record = (commit: string, viewpoints: string) =>
  `# Audit record: 2026-12-24\n\n- Commit: ${commit}\n- Viewpoints: ${viewpoints}\n`;

let next = 0;
const issue = (body: string | null, association = "MEMBER", date = "2026-12-24") => ({
  number: ++next,
  title: `Audit record: ${date}`,
  body,
  association,
  url: `https://example.com/${next}`,
});
// GitHub と同じに、新しい順に渡す。gh は、issue を1行に1つずつ出す
const fake = (...issues: ReturnType<typeof issue>[]) =>
  fakeShell([], {
    "gh api": issues
      .toReversed()
      .map((each) => JSON.stringify(each))
      .join("\n"),
  });

const printed = (method: "log" | "error") => vi.mocked(console[method]).mock.calls.join("\n");

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("read", () => {
  it("記録を、閉じた issue も入れた全部のページから読み、本文を題と場所と並べて出す", () => {
    const one = issue(record(OLD, "security (whole)"));
    const shell = fake(one);
    expect(main(["read"], shell)).toBe(0);
    expect(shell.ran).toEqual([
      expect.stringContaining("issues?state=all&per_page=100 --paginate"),
    ]);
    // 項目を取り違えると、どの issue も信頼できない人のものに見え、記録がないと答えてしまう
    expect(shell.ran[0]).toContain("association: .author_association, url: .html_url}");
    expect(printed("log")).toContain(`=== ${one.title} ${one.url}\n${one.body}`);
  });

  it("issue の一覧から選ぶ jq は、題で選び、PR を除く", () => {
    const shell = fake();
    main(["read"], shell);
    const filter = / --jq (.+)$/.exec(shell.ran[0]!)![1]!;
    const listed = (number: number, title: string, pull_request: object | null) => ({
      number,
      title,
      pull_request,
      body: "",
      author_association: "OWNER",
      html_url: "https://example.com/a",
    });
    const input = JSON.stringify([
      listed(1, "Audit record: 2026-12-24", null),
      listed(2, "Audit record: 2026-12-24", {}),
      listed(3, "Read an Audit record: 2026-12-24", null),
    ]);
    const found = execFileSync("jq", ["-c", filter], { input, encoding: "utf8" });
    expect(found.trim().split("\n")).toEqual([expect.stringContaining('"number":1,')]);
  });

  it("古い日のものから、同じ日なら先に開いたものから並べる", () => {
    const late = issue(record(NEW, "sync (whole)"), "MEMBER", "2027-01-02");
    const first = issue(record(OLD, "sync (whole)"));
    const second = issue(record("c".repeat(40), "sync (whole)"));
    expect(main(["read", "sync"], fake(late, first, second))).toBe(0);
    const urls = [...printed("log").matchAll(/^=== .* (\S+)$/gm)].map(([, url]) => url);
    expect(urls).toEqual([first.url, second.url, late.url]);
    expect(printed("log")).toContain(`sync: last audited at ${NEW}, ${late.url}`);
  });

  it("観点ごとに、それを見た最後の記録のコミットを出す。変わった所だけを見たものなら、全体を見た最後のものも", () => {
    const old = issue(record(OLD, "security (whole), bugs (whole)"));
    const latest = issue(record(NEW, `sync, bugs (changed since ${OLD})`));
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
    const first = issue(record("c".repeat(40), "sync (whole)"));
    const old = issue(record(OLD, "sync, bugs (whole)"));
    const latest = issue(record(NEW, `sync (changed since ${OLD}), docs (changed since ${OLD})`));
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
    const old = issue(record(OLD, "sync (whole)"));
    const latest = issue(record(NEW, "docs (only W24, W44), sync (only N1, N2)"));
    expect(main(["read", "sync", "docs"], fake(old, latest))).toBe(0);
    expect(printed("log")).toContain(
      `sync: last audited at ${OLD}, ${old.url}\ndocs: no record to start from`,
    );
  });

  it("記録が1つもなければ、どの観点にも記録がないと伝える", () => {
    expect(main(["read", "security"], fake())).toBe(0);
    expect(printed("log")).toBe("security: no record to start from");
  });

  it("GitHub の画面で直した記録(改行が CRLF)も読む", () => {
    const edited = issue(record(OLD, "security (whole)").replaceAll("\n", "\r\n"));
    expect(main(["read", "security"], fake(edited))).toBe(0);
    expect(printed("log")).toContain(`security: last audited at ${OLD}`);
  });

  it("ほかの人の issue と、題が決まりの形でない issue は使わない", () => {
    const strangers = ["NONE", "CONTRIBUTOR"].map((each) =>
      issue(record(NEW, "security (whole)"), each),
    );
    const talk = issue(record(NEW, "security (whole)"), "OWNER", "2026-12-24 is missing");
    expect(main(["read", "security"], fake(...strangers, talk))).toBe(0);
    expect(printed("log")).toBe("security: no record to start from");
  });

  it.each([
    ["コミットの行がない", "# Audit record: 2026-12-24\n\n- Viewpoints: security (whole)"],
    ["コミットが短い", record("0977ba216", "security (whole)")],
    ["観点の行がない", `# Audit record: 2026-12-24\n\n- Commit: ${NEW}`],
    ["本文のない", null],
  ])("%s記録があれば、そう伝えて 1 で終わる", (_, body) => {
    const good = issue(record(OLD, "security (whole)"));
    const broken = issue(body);
    expect(main(["read", "security"], fake(good, broken))).toBe(1);
    expect(printed("log")).toContain(`security: last audited at ${OLD}`);
    expect(printed("error")).toContain(broken.url);
  });
});

describe("post", () => {
  const ISSUES = "gh api repos/{owner}/{repo}/issues";
  const OPEN = `${ISSUES} -F body=@record.md -f title=Audit record: 2026-12-24 --jq .html_url`;
  const CLOSE = `${ISSUES}/34 -X PATCH -f state=closed --jq .html_url`;
  const URL = "https://example.com/issues/34";
  const whole = () => record(NEW, "security (whole)");

  it("次に読める記録なら、初めの行を題にした issue を開いて、すぐに閉じ、その場所を出す", () => {
    const shell = fakeShell([], { [OPEN]: URL });
    expect(main(["post", "record.md"], shell, whole)).toBe(0);
    expect(shell.ran).toEqual([OPEN, CLOSE]);
    expect(console.log).toHaveBeenCalledWith(URL);
  });

  it("閉じられなければ、どの issue が開いたままかを言い、残し直さないように言って、1 で終わる", () => {
    const shell = fakeShell([CLOSE], { [OPEN]: URL, [CLOSE]: "gh: Forbidden (HTTP 403)" });
    expect(main(["post", "record.md"], shell, whole)).toBe(1);
    expect(console.log).toHaveBeenCalledWith(URL);
    expect(printed("error")).toMatch(/#34, .*still open.*don't post[^]*HTTP 403/);
  });

  it("開けなければ、閉じようとせずに、理由を出して 1 で終わる", () => {
    const shell = fakeShell([OPEN], { [OPEN]: "gh: Not Found (HTTP 404)" });
    expect(main(["post", "record.md"], shell, whole)).toBe(1);
    expect(shell.ran).toEqual([OPEN]);
    expect(printed("error")).toContain("HTTP 404");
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
    ["初めの行が見出しでない", record(NEW, "security (whole)").replace("# ", "")],
    ["日付の形が違う", record(NEW, "security (whole)").replace("2026-12-24", "24 Dec")],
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
