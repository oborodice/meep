import { beforeEach, describe, expect, it, vi } from "vitest";
import { ALL, TRASH, categoryRoute } from "./routes";

// Node.js には URL と履歴がないため、使う分だけの代わりを置く。
// 履歴(entries)は積んだパスを並べ、戻る(back)で1つ前のパスにして popstate を送る
let path: string;
let entries: string[];
let events: EventTarget;

function stubLocation(start: string) {
  path = start;
  entries = [start];
  events = new EventTarget();
  vi.stubGlobal("location", {
    get pathname() {
      return path;
    },
  });
  vi.stubGlobal("history", {
    pushState: vi.fn((_state: unknown, _title: string, url: string) => {
      entries.push(url);
      path = url;
    }),
    replaceState: vi.fn((_state: unknown, _title: string, url: string) => {
      entries[entries.length - 1] = url;
      path = url;
    }),
  });
  vi.stubGlobal("addEventListener", events.addEventListener.bind(events));
}

function back() {
  entries.pop();
  path = entries.at(-1) ?? "/";
  events.dispatchEvent(new Event("popstate"));
}

// 開いたときのパスを決めてから読み込む(読み込んだときにパスを読むため、テストごとに読み込み直す)
async function load(start = "/") {
  stubLocation(start);
  vi.resetModules();
  return (await import("./route.svelte")).route;
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

describe("開いたとき", () => {
  it.each([
    ["/", ALL],
    ["/trash", TRASH],
    ["/category/c1", categoryRoute("c1")],
  ])("%s で開いたら、その画面を出す", async (start, current) => {
    const route = await load(start);
    expect(route.current).toEqual(current);
    expect(history.replaceState).not.toHaveBeenCalled();
  });

  // ID に使えない文字が入っていても、パスから戻せる(ID は UUID なので、ふつうは起きない)
  it("カテゴリの ID は、パスに書けるよう符号にし、開いたときに戻す", async () => {
    const route = await load("/category/a%2Fb");
    expect(route.current).toEqual(categoryRoute("a/b"));
    expect(route.path(categoryRoute("a/b"))).toBe("/category/a%2Fb");
  });

  it.each(["/foo", "/trash/x", "/category", "/category/", "/category/a/b"])(
    "知らないパス(%s)で開いたら、すべてのメモを出し、URL を / に直す(履歴は増やさない)",
    async (start) => {
      const route = await load(start);
      expect(route.current).toEqual(ALL);
      expect(entries).toEqual(["/"]);
    },
  );
});

describe("切り替える(go)", () => {
  it("画面を切り替え、履歴に積む", async () => {
    const route = await load();
    route.go(TRASH);
    route.go(categoryRoute("c1"));
    expect(route.current).toEqual(categoryRoute("c1"));
    expect(entries).toEqual(["/", "/trash", "/category/c1"]);
  });

  it("今の画面と同じなら、履歴に積まない(戻るが空振りしないように)", async () => {
    const route = await load("/category/c1");
    route.go(categoryRoute("c1"));
    expect(entries).toEqual(["/category/c1"]);
  });

  it("別のカテゴリへは、切り替えて履歴に積む", async () => {
    const route = await load("/category/c1");
    route.go(categoryRoute("c2"));
    expect(route.current).toEqual(categoryRoute("c2"));
    expect(entries).toEqual(["/category/c1", "/category/c2"]);
  });

  it("戻ったら、前の画面に戻す", async () => {
    const route = await load();
    route.go(categoryRoute("c1"));
    back();
    expect(route.current).toEqual(ALL);
  });

  it("戻った先が知らないパスなら、すべてのメモを出す", async () => {
    const route = await load();
    route.go(TRASH);
    // 履歴の1つ前を、知らないパスにしておく
    entries[0] = "/foo";
    back();
    expect(route.current).toEqual(ALL);
  });

  it("切り替わったことが画面に伝わる", async () => {
    const route = await load();
    // 見張りの補助は、読み込み直した route と同じ Svelte を使うよう、読み込み直した後に読み込む
    const { watch, flushSync } = await import("../../test/watch.svelte");
    const seen = watch(() => route.current);
    route.go(TRASH);
    flushSync();
    back();
    flushSync();
    expect(seen).toEqual([ALL, TRASH, ALL]);
  });
});

describe("置き換える(replace)", () => {
  it("画面を切り替え、今の履歴を置き換える(戻るで、前の画面に戻らない)", async () => {
    const route = await load();
    route.go(categoryRoute("gone"));
    route.replace(ALL);
    expect(route.current).toEqual(ALL);
    expect(entries).toEqual(["/", "/"]);
  });
});

describe("今の画面か(is)", () => {
  it("同じ画面なら true。カテゴリは ID まで見る", async () => {
    const route = await load("/category/c1");
    expect(route.is(categoryRoute("c1"))).toBe(true);
    expect(route.is(categoryRoute("c2"))).toBe(false);
    expect(route.is(ALL)).toBe(false);
  });
});

it("リンクに使うパスを返す", async () => {
  const route = await load();
  expect(route.path(ALL)).toBe("/");
  expect(route.path(TRASH)).toBe("/trash");
  expect(route.path(categoryRoute("c1"))).toBe("/category/c1");
});
