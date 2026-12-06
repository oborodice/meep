import { beforeEach, describe, expect, it, vi } from "vitest";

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
    ["/", "all"],
    ["/trash", "trash"],
  ] as const)("%s で開いたら、その画面を出す", async (start, current) => {
    const route = await load(start);
    expect(route.current).toBe(current);
    expect(history.replaceState).not.toHaveBeenCalled();
  });

  it.each(["/foo", "/trash/x", "/category/1"])(
    "知らないパス(%s)で開いたら、すべてのメモを出し、URL を / に直す(履歴は増やさない)",
    async (start) => {
      const route = await load(start);
      expect(route.current).toBe("all");
      expect(entries).toEqual(["/"]);
    },
  );
});

describe("切り替える(go)", () => {
  it("画面を切り替え、履歴に積む", async () => {
    const route = await load();
    route.go("trash");
    expect(route.current).toBe("trash");
    expect(entries).toEqual(["/", "/trash"]);
  });

  it("今の画面と同じなら、履歴に積まない(戻るが空振りしないように)", async () => {
    const route = await load("/trash");
    route.go("trash");
    expect(entries).toEqual(["/trash"]);
  });

  it("戻ったら、前の画面に戻す", async () => {
    const route = await load();
    route.go("trash");
    back();
    expect(route.current).toBe("all");
  });

  it("戻った先が知らないパスなら、すべてのメモを出す", async () => {
    const route = await load();
    route.go("trash");
    // 履歴の1つ前を、知らないパスにしておく
    entries[0] = "/foo";
    back();
    expect(route.current).toBe("all");
  });

  it("切り替わったことが画面に伝わる", async () => {
    const route = await load();
    // 見張りの補助は、読み込み直した route と同じ Svelte を使うよう、読み込み直した後に読み込む
    const { watch, flushSync } = await import("../../test/watch.svelte");
    const seen = watch(() => route.current);
    route.go("trash");
    flushSync();
    back();
    flushSync();
    expect(seen).toEqual(["all", "trash", "all"]);
  });
});

it("リンクに使うパスを返す", async () => {
  const route = await load();
  expect(route.path("all")).toBe("/");
  expect(route.path("trash")).toBe("/trash");
});
