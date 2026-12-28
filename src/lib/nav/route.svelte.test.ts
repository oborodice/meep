import { describe, expect, it, vi } from "vitest";
import { ALL, TRASH, categoryRoute } from "./routes";

// パスの細かい決まり(符号の戻し・どのパスを知らないとみなすか・同じ画面か)は、routes のテストで確かめている。
// ここでは、開いたとき・戻る・切り替えるときに、URL と履歴をどう扱うかを確かめる

// Node.js には URL と履歴がないため、使う分だけの代わりを置く。
// 履歴(entries)は積んだパスを並べ、戻る(back)で1つ前のパスと state にして popstate を送る
let path: string;
let entries: string[];
let states: unknown[];
let events: EventTarget;

function stubLocation(start: string) {
  path = start;
  entries = [start];
  states = [null];
  events = new EventTarget();
  vi.stubGlobal("location", {
    get pathname() {
      return path;
    },
  });
  const stub = {
    state: null as unknown,
    pushState: vi.fn((state: unknown, _title: string, url?: string) => {
      entries.push(url ?? path);
      states.push(state);
      path = url ?? path;
      stub.state = state;
    }),
    replaceState: vi.fn((state: unknown, _title: string, url: string) => {
      entries[entries.length - 1] = url;
      states[states.length - 1] = state;
      path = url;
      stub.state = state;
    }),
  };
  vi.stubGlobal("history", stub);
  vi.stubGlobal("addEventListener", events.addEventListener.bind(events));
}

function back() {
  entries.pop();
  states.pop();
  path = entries.at(-1) ?? "/";
  (history as { state: unknown }).state = states.at(-1) ?? null;
  events.dispatchEvent(new Event("popstate"));
}

// 開いたときのパスを決めてから読み込む(読み込んだときにパスを読むため、テストごとに読み込み直す)
async function load(start = "/") {
  stubLocation(start);
  vi.resetModules();
  return (await import("./route.svelte")).route;
}

describe("開いたとき", () => {
  it("パスの画面を出し、URL はそのまま", async () => {
    const [start, current] = ["/category/c1", categoryRoute("c1")];
    const route = await load(start);
    expect(route.current).toEqual(current);
    expect(history.replaceState).not.toHaveBeenCalled();
  });

  it("知らないパスで開いたら、全てのメモを出し、URL を / に直す(履歴は増やさない)", async () => {
    const route = await load("/foo");
    expect(route.current).toEqual(ALL);
    expect(entries).toEqual(["/"]);
  });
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

  it("重ねたもの(引き出したサイドバー)の印の上から移ったら、印を移った画面に置き換える(閉じるときに戻らず、「戻る」も空振りしないように)", async () => {
    const route = await load();
    // 重ねたものを開いて、印を足した(URL は変えない)
    history.pushState({ layer: 1 }, "", "/");
    route.go(TRASH);
    expect(route.current).toEqual(TRASH);
    expect(entries).toEqual(["/", "/trash"]);
    expect(history.state).toBeNull();
  });

  it("戻ったら、前の画面に戻す", async () => {
    const route = await load();
    route.go(categoryRoute("c1"));
    back();
    expect(route.current).toEqual(ALL);
  });

  it("戻った先が知らないパスなら、全てのメモを出す", async () => {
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

describe("重ねたものの印の上で置き換える(replace)", () => {
  // 今のカテゴリの画面で重ねたものを開き、印を足した(URL は変えない)後に、そのカテゴリが消えて置き換えた
  async function replacedOnMark() {
    const route = await load("/category/gone");
    history.pushState({ layer: 1 }, "");
    route.replace(ALL);
    return route;
  }

  it("印のまま URL だけを替える(「戻る」で、重ねたものを閉じるだけにするため)", async () => {
    const route = await replacedOnMark();
    expect(route.current).toEqual(ALL);
    expect(entries).toEqual(["/category/gone", "/"]);
    expect(history.state).toEqual({ layer: 1 });
  });

  it("前の画面で見ていた所(place)は、移った画面に持ち越さない", async () => {
    const route = await load("/category/gone");
    history.pushState({ layer: 1, place: { id: "m1", index: 3, top: 0 } }, "");
    route.replace(ALL);
    expect(history.state).toEqual({ layer: 1 });
  });

  it("印から戻ったら、印の下も置き換え、なくなった画面を通らない", async () => {
    const route = await replacedOnMark();
    // 1回目と同じ画面に、もう一度置き換えても、印の下の元のパスを覚えている(消したときに2か所から置き換えるため)
    route.replace(ALL);
    back();
    expect(entries).toEqual(["/"]);
    expect(route.current).toEqual(ALL);
  });

  it("印から画面を選び、さらに進んでから戻っても、印の下に来たときに置き換える(途中で戻った先では置き換えない)", async () => {
    const route = await replacedOnMark();
    route.go(TRASH);
    route.go(categoryRoute("c1"));
    back();
    expect(entries).toEqual(["/category/gone", "/trash"]);
    back();
    expect(entries).toEqual(["/"]);
    expect(route.current).toEqual(ALL);
  });

  it("なくなった画面の履歴がほかにもあれば、そこに戻ったときも置き換える(同じカテゴリを2回開いていたとき)", async () => {
    const route = await load("/category/gone");
    route.go(TRASH);
    route.go(categoryRoute("gone"));
    history.pushState({ layer: 1 }, "");
    route.replace(ALL);
    back();
    back();
    back();
    expect(entries).toEqual(["/"]);
    expect(route.current).toEqual(ALL);
  });
});

describe("今の画面か(is)", () => {
  it("今の画面と同じなら true、違えば false", async () => {
    const route = await load("/category/c1");
    expect(route.is(categoryRoute("c1"))).toBe(true);
    expect(route.is(TRASH)).toBe(false);
  });
});

it("リンクに使うパスを返す", async () => {
  const route = await load();
  expect(route.path(TRASH)).toBe("/trash");
});
