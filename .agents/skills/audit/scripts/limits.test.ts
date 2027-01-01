import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { main, type Fetch } from "./limits.ts";

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "limits-test-"));
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => rmSync(folder, { recursive: true }));

const PAGE = "Text\n\n| Limit | Free |\n| --- | --- |\n| Size | 1 MB |\n";

it("表の行だけを、罫線・リンクの先・注の番号を除いて出す", async () => {
  const table = "| A | B |\n| :-- | --: |\n| [Size](/d1/)<sup>1</sup> | 1 MB<br>a day |";
  await main([folder], async () => new Response(`Text\n\n${table}\n\nText`));
  const [, ...rows] = vi.mocked(console.log).mock.calls.slice(0, 3);
  expect(rows).toEqual([["  | A | B |"], ["  | Size | 1 MB a day |"]]);
});

it("各ページを、まだないフォルダにも残し、表の行を出す", async () => {
  const fetchPage = vi.fn<Fetch>(async () => new Response(PAGE));
  expect(await main([join(folder, "new")], fetchPage)).toBe(0);
  expect(fetchPage).toHaveBeenCalledWith(
    "https://developers.cloudflare.com/d1/platform/limits/index.md",
  );
  expect(readFileSync(join(folder, "new/limits/d1-platform-limits.md"), "utf8")).toBe(PAGE);
  expect(console.log).toHaveBeenCalledWith("  | Size | 1 MB |");
});

it("読めないページがあれば、それを知らせて残りを出し、1 で終わる", async () => {
  const fetchPage: Fetch = async (url) =>
    url.includes("/r2/pricing/") ? new Response("", { status: 404 }) : new Response(PAGE);
  expect(await main([folder], fetchPage)).toBe(1);
  expect(console.error).toHaveBeenCalledWith(
    "Not read: https://developers.cloudflare.com/r2/pricing/ (the host answered 404)",
  );
  expect(console.error).toHaveBeenCalledTimes(1);
  expect(console.log).toHaveBeenCalledWith("  | Size | 1 MB |");
});

it("つながらなければ、その理由と、プロキシの使い方を出す", async () => {
  const cause = new Error("other side closed");
  const fetchPage: Fetch = () => Promise.reject(new TypeError("fetch failed", { cause }));
  expect(await main([folder], fetchPage, {})).toBe(1);
  const lines = vi.mocked(console.error).mock.calls.map(([line]) => String(line));
  expect(lines[0]).toContain("(no connection: other side closed)");
  expect(lines.filter((line) => line.includes("NODE_USE_ENV_PROXY=1"))).toHaveLength(1);
});

it("プロキシをもう使っているのにつながらなければ、使い方は出さない", async () => {
  const fetchPage: Fetch = () => Promise.reject(new TypeError("fetch failed"));
  expect(await main([folder], fetchPage, { NODE_USE_ENV_PROXY: "1" })).toBe(1);
  expect(vi.mocked(console.error).mock.calls.flat().join("\n")).not.toContain("NODE_USE_ENV_PROXY");
});

it("ページを読む途中で切れても、その理由を出す", async () => {
  const cut = new TypeError("terminated", { cause: new Error("other side closed") });
  const body = new ReadableStream({ start: (stream) => stream.error(cut) });
  expect(await main([folder], async () => new Response(body))).toBe(1);
  expect(console.error).toHaveBeenCalledWith(
    expect.stringContaining("(no connection: other side closed)"),
  );
});

it("表のないページは、黙って飛ばさずに知らせる", async () => {
  await main([folder], async () => new Response("Text"));
  expect(console.log).toHaveBeenCalledWith("  no table: read the page");
});

it.each([
  ["引数がない", []],
  ["引数が多い", ["a", "b"]],
  ["知らないフラグがある", ["--free", "a"]],
])("%sときは、何も読まずに使い方を出す", async (_, args) => {
  const fetchPage = vi.fn<Fetch>();
  expect(await main(args, fetchPage)).toBe(WRONG_ARGS);
  expect(fetchPage).not.toHaveBeenCalled();
});
