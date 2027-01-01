import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { main } from "./external-links.ts";

type Page = { status?: number; url?: string; html?: string };

// a.md の中身と、どの行き先にも返すページを渡し、出した行(最後の件数の行は分けて)と、開いた行き先を返す
async function open(text: string, { status = 200, url, html = "" }: Page = {}) {
  const opened: string[] = [];
  const fetchPage = async (input: unknown) => {
    opened.push(String(input));
    const response = new Response(html, { status });
    // 本物の Response の url は、移った先を指す
    Object.defineProperty(response, "url", { value: url ?? String(input) });
    return response;
  };
  expect(await main(["a.md"], fakeShell([]), () => text, fetchPage)).toBe(0);
  const lines = vi.mocked(console.log).mock.calls.map(([line]) => String(line));
  return { lines: lines.slice(0, -1), count: lines.at(-1), opened };
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it.each([
  ["開けるもの", "https://a.test/x", {}],
  ["終わりの / や ?… が足されただけのもの", "https://a.test", { url: "https://a.test/?hl=en" }],
  ["ページに見出しがあるもの", "https://a.test/#top", { html: '<h1 class="x" id="top">' }],
  ["名前で指す見出し", "https://a.test/#top", { html: "<a name=top>" }],
  ["GitHub の見出し", "https://a.test/#top", { html: '<a id="user-content-top">' }],
])("%sは出さない", async (_, link, page) => {
  expect((await open(`[x](${link})`, page)).lines).toEqual([]);
});

it.each([
  ["読めないもの", "https://a.test/x", { status: 404 }, "answers 404"],
  ["移ったもの", "https://a.test/x", { url: "https://b.test/y" }, "leads to https://b.test/y"],
  [
    "見出しがないもの",
    "https://a.test/x#top",
    { html: '<h1 id="topic">' },
    "has no #top in its HTML",
  ],
])("%sは、何が違うかを場所と一緒に出す", async (_, link, page, problem) => {
  expect((await open(`# A\n\n[x](${link})`, page)).lines).toEqual([`${link} ${problem} (a.md:3)`]);
});

it("つながらないものも出し、残りを続ける", async () => {
  const fetchPage = vi.fn(async () => {
    throw new TypeError("fetch failed", { cause: new Error("no network") });
  });
  const text = "[a](https://a.test) [b](https://b.test)";
  expect(await main(["a.md"], fakeShell([]), () => text, fetchPage)).toBe(0);
  expect(console.log).toHaveBeenCalledWith("https://b.test can't be opened: no network (a.md:1)");
});

it("待っても答えないものは、待つのをやめて出す", async () => {
  const signal = AbortSignal.abort(new Error("took too long"));
  vi.spyOn(AbortSignal, "timeout").mockReturnValue(signal);
  const fetchPage = async (_: unknown, init?: RequestInit) => {
    init?.signal?.throwIfAborted();
    return new Response("");
  };
  expect(await main(["a.md"], fakeShell([]), () => "[a](https://a.test)", fetchPage)).toBe(0);
  expect(console.log).toHaveBeenCalledWith(
    "https://a.test can't be opened: took too long (a.md:1)",
  );
});

it("最後に、見るべきリンクの数と、全部の数を出す", async () => {
  const text = "[a](https://a.test/x) [b](https://a.test/y#top) [c](https://a.test/z#top)";
  expect((await open(text)).count).toBe("2 of 3 links to look at.");
});

it("同じ行き先は1度だけ開き、書いてある場所を並べる。リポジトリの中へのリンクは開かない", async () => {
  const text = "[a](https://a.test/x)\n[b](https://a.test/x) [c](docs/UI.md)";
  const { lines, opened } = await open(text, { status: 500 });
  expect(opened).toEqual(["https://a.test/x"]);
  expect(lines).toEqual(["https://a.test/x answers 500 (a.md:1, a.md:2)"]);
});

it("文書を読めなければ、理由を出して 1 で終わる", async () => {
  expect(await main([], fakeShell(["git ls-files *.md"]))).toBe(1);
  expect(console.error).toHaveBeenCalledWith("failed: git ls-files *.md");
});

it("知らないフラグには、使い方を出す", async () => {
  const shell = fakeShell([]);
  expect(await main(["--all"], shell)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});
