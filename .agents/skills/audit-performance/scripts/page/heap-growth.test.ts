import { expect, it } from "vitest";
import { growthBetween, readHeap, type Heap, type Snapshot } from "./heap-growth.ts";

const NODE_TYPES = [
  "hidden",
  "string",
  "concatenated string",
  "object",
  "closure",
  "native",
  "array",
  "number",
];
const EDGE_TYPES = ["element", "hidden", "property", "weak"];
const [UNKNOWN, ON_PAGE, OFF_PAGE] = [0, 1, 2];

// 残っているもの1つ。初めに書いたものが根。holds は、[種類, 名前か番号, 相手の id]
interface Item {
  id: number;
  name: string;
  type?: string;
  detachedness?: number;
  size?: number;
  holds?: [kind: string, label: string | number, to: number][];
}

// スナップショットの形(数の並びと、文字の表)にしてから読む
function heapOf(...items: Item[]): Heap {
  const strings: string[] = [];
  const indexOf = (text: string) => {
    if (!strings.includes(text)) strings.push(text);
    return strings.indexOf(text);
  };
  const placeOf = new Map(items.map(({ id }, i) => [id, i]));
  const node_fields = ["type", "name", "id", "self_size", "edge_count", "detachedness"];
  const snapshot: Snapshot = {
    snapshot: {
      meta: {
        node_fields,
        node_types: [NODE_TYPES],
        edge_fields: ["type", "name_or_index", "to_node"],
        edge_types: [EDGE_TYPES],
      },
    },
    nodes: items.flatMap(
      ({ id, name, type = "native", detachedness = UNKNOWN, size = 0, holds = [] }) => [
        NODE_TYPES.indexOf(type),
        indexOf(name),
        id,
        size,
        holds.length,
        detachedness,
      ],
    ),
    edges: items.flatMap(({ holds = [] }) =>
      holds.flatMap(([kind, label, to]) => [
        EDGE_TYPES.indexOf(kind),
        typeof label === "number" ? label : indexOf(label),
        (placeOf.get(to) ?? 0) * node_fields.length,
      ]),
    ),
    strings,
  };
  return readHeap(snapshot);
}

const ROOT = { id: 1, name: "", type: "hidden" };
const before = heapOf({ ...ROOT, holds: [["property", "window", 2]] }, { id: 2, name: "Window" });

const ELEMENTS =
  "New elements that aren't on the page, how many, and what holds them, from the root:";
const OTHERS = "New things of other kinds, how many, and what holds them, from the root:";
// title の下の行
const below = (title: string, growth: string) =>
  growth.split(`\n${title}\n`)[1]?.split("\n\n")[0].split("\n") ?? [];
// 増えた種類の行
const kinds = (growth: string) => growth.split("\n\n")[1].split("\n");
const holdsAll = (...ids: number[]): Item["holds"] => ids.map((id) => ["property", `at${id}`, id]);

it("大きさ、増えた種類、新しい要素とほかのものの持ち主を、順に返す", () => {
  const after = heapOf(
    { ...ROOT, holds: [["property", "window", 2]] },
    { id: 2, name: "Window", size: 2_500_000, holds: [["property", "kept", 3]] },
    { id: 3, name: "Array", type: "object", holds: [["element", 0, 4]] },
    { id: 4, name: '<li class="a">' },
  );
  expect(growthBetween(before, after).split("\n")).toEqual([
    "The heap: 0.0 → 2.5 MB. Numbers and arrays are only in this size.",
    "",
    "+1 <li> (0 → 1)",
    "+1 Array (0 → 1)",
    "",
    ELEMENTS,
    '- 1: window: Window → kept: Array → <li class="a">',
    "",
    OTHERS,
    "- 1: window: Window → kept: Array",
  ]);
});

it("種類は、要素を先に、多い順に並べ、属性や文字の中身が違っても、同じ種類に数える", () => {
  const after = heapOf(
    { ...ROOT, holds: holdsAll(3, 4, 5, 6, 7, 8, 9, 10) },
    { id: 3, name: "<b>" },
    { id: 4, name: '<i class="a">' },
    { id: 5, name: '<i class="b">' },
    { id: 6, name: "本文", type: "string" },
    { id: 7, name: "<i> の話", type: "string" },
    { id: 8, name: "(concatenated string)", type: "concatenated string" },
    { id: 9, name: "act", type: "closure" },
    { id: 10, name: "", type: "object" },
  );
  const growth = growthBetween(before, after);
  expect(kinds(growth)).toEqual([
    "+2 <i> (0 → 2)",
    "+1 <b> (0 → 1)",
    "+3 (string) (0 → 3)",
    "+1 act (0 → 1)",
    "+1 (no name) (0 → 1)",
  ]);
  expect(below(ELEMENTS, growth)).toEqual(['- 2: at4: <i class="a">', "- 1: at3: <b>"]);
});

it("ブラウザの中だけのものと配列は、種類にも持ち主にも出さず、大きさにだけ入れる", () => {
  const inner = ["blink::ComputedStyle", "v8::internal::Wrapper", "system / Context"];
  const after = heapOf(
    { ...ROOT, holds: holdsAll(3, 4, 5, 6) },
    ...inner.map((name, i) => ({ id: i + 3, name, type: "object" })),
    { id: 6, name: "(object elements)", type: "array", size: 54_000_000 },
  );
  expect(growthBetween(before, after).split("\n")).toEqual([
    "The heap: 0.0 → 54.0 MB. Numbers and arrays are only in this size.",
    "",
    "No kind of element, object, function or string grew",
  ]);
});

it("弱い参照の道は、短くても通らず、弱い参照にだけ残るものの持ち主は出さない", () => {
  const after = heapOf(
    {
      ...ROOT,
      holds: [
        ["weak", "cache", 3],
        ["property", "window", 2],
        ["weak", "gone", 5],
      ],
    },
    { id: 2, name: "Window", holds: [["property", "shown", 3]] },
    { id: 3, name: "<p>" },
    { id: 5, name: "<b>" },
  );
  expect(below(ELEMENTS, growthBetween(before, after))).toEqual([
    "- 1: window: Window → shown: <p>",
  ]);
});

it("番号・ID・属性だけが違う道は1つに数え、多く持つ順に並べる", () => {
  const ids = ["0b54f1bc-1c2d-4e5f-8a9b-0c1d2e3f4a5b", "1c65a2cd-2d3e-4f60-9bac-1d2e3f4a5b6c"];
  const after = heapOf(
    {
      ...ROOT,
      holds: [
        ["property", "a", 3],
        ["property", "ab", 4],
        ["property", "cards", 5],
      ],
    },
    { id: 3, name: "<i>" },
    { id: 4, name: "<i>" },
    { id: 5, name: "Object", type: "object", holds: ids.map((id, i) => ["property", id, i + 6]) },
    { id: 6, name: "Entry", type: "object", holds: [["property", "7 / card", 8]] },
    { id: 7, name: "Entry", type: "object", holds: [["property", "8 / card", 9]] },
    { id: 8, name: '<article data-id="い">' },
    { id: 9, name: '<article data-id="ろ">' },
  );
  expect(below(ELEMENTS, growthBetween(before, after))).toEqual([
    `- 2: cards: Object → ${ids[0]}: Entry → 7 / card: <article data-id="い">`,
    "- 1: a: <i>",
    "- 1: ab: <i>",
  ]);
});

it("次々につながるものは、長くても、つながりの先を1つに数える", () => {
  const LENGTH = 10_000;
  const links = Array.from({ length: LENGTH }, (_, i): Item[] => [
    {
      id: 2 * i + 3,
      name: "Object",
      type: "object",
      holds: [
        ["property", "card", 2 * i + 4],
        // 終わりは、行き先のない弱い参照
        [i < LENGTH - 1 ? "property" : "weak", "next", 2 * i + 5],
      ],
    },
    { id: 2 * i + 4, name: "<li>" },
  ]);
  const after = heapOf({ ...ROOT, holds: [["property", "leak", 3]] }, ...links.flat());
  expect(below(ELEMENTS, growthBetween(before, after))).toEqual([
    `- ${LENGTH - 1}: leak: Object → next: Object → card: <li>`,
    "- 1: leak: Object → card: <li>",
  ]);
});

it("番号でだけ持つ所には、名前を付けない", () => {
  const after = heapOf(
    {
      ...ROOT,
      holds: [
        ["hidden", 1, 3],
        ["element", 1, 4],
      ],
    },
    { id: 3, name: "<form>" },
    { id: 4, name: "<p>" },
  );
  expect(below(ELEMENTS, growthBetween(before, after))).toEqual(["- 1: <form>", "- 1: <p>"]);
});

it("いくつもの道で届くものも、新しい要素の先の要素も、初めの道に1度だけ数える", () => {
  const after = heapOf(
    {
      ...ROOT,
      holds: [
        ["property", "a", 3],
        ["property", "b", 3],
      ],
    },
    { id: 3, name: "<form>", holds: [["element", 2, 4]] },
    { id: 4, name: "<p>" },
  );
  expect(below(ELEMENTS, growthBetween(before, after))).toEqual(["- 2: a: <form>"]);
});

it("画面に出ている要素とその中身と、前からある要素は、持ち主を出さない", () => {
  const was = heapOf({ ...ROOT, holds: [["property", "old", 2]] }, { id: 2, name: "<old>" });
  const after = heapOf(
    {
      ...ROOT,
      holds: [
        ["property", "old", 2],
        ["property", "page", 3],
        ["property", "left", 4],
      ],
    },
    { id: 2, name: "<old>" },
    {
      id: 3,
      name: "<new>",
      detachedness: ON_PAGE,
      holds: [
        ["element", 1, 5],
        ["element", 2, 7],
      ],
    },
    { id: 4, name: "<left>" },
    { id: 5, name: "Text", holds: [["element", 1, 6]] },
    { id: 6, name: "<inside>" },
    { id: 7, name: "Comment", holds: [["element", 1, 8]] },
    { id: 8, name: "<inside>" },
  );
  expect(below(ELEMENTS, growthBetween(was, after))).toEqual(["- 1: left: <left>"]);
});

it("ほかのものは、新しい要素が持つものを除き、前からある要素にコードが付けた要素は、画面に出ているとみなさない", () => {
  const main = { id: 2, name: "<main>", detachedness: ON_PAGE };
  const was = heapOf({ ...ROOT, holds: [["property", "page", 2]] }, main);
  const after = heapOf(
    {
      ...ROOT,
      holds: [
        ["property", "page", 2],
        ["property", "left", 3],
      ],
    },
    { ...main, holds: [["property", "kept", 5]] },
    { id: 3, name: "<left>", holds: [["property", "own", 4]] },
    { id: 4, name: "Own", type: "object", holds: [["property", "more", 7]] },
    { id: 5, name: "Array", type: "object", holds: [["element", 0, 6]] },
    { id: 6, name: "<li>" },
    { id: 7, name: "More", type: "object" },
  );
  const growth = growthBetween(was, after);
  expect(below(OTHERS, growth)).toEqual(["- 1: page: <main> → kept: Array"]);
  expect(below(ELEMENTS, growth)).toEqual([
    "- 1: left: <left>",
    "- 1: page: <main> → kept: Array → <li>",
  ]);
});

it("画面に出ている要素が直に持つ要素も、外れたと分かるものは、画面に出ているとみなさない", () => {
  const main = { id: 2, name: "<main>", detachedness: ON_PAGE };
  const was = heapOf({ ...ROOT, holds: [["property", "page", 2]] }, main);
  const after = heapOf(
    { ...ROOT, holds: [["property", "page", 2]] },
    { ...main, holds: [["property", "kept", 3]] },
    { id: 3, name: "<li>", detachedness: OFF_PAGE },
  );
  expect(below(ELEMENTS, growthBetween(was, after))).toEqual(["- 1: page: <main> → kept: <li>"]);
});

it("数の値は、撮るたびに新しい文字として付くため、数えない", () => {
  const withValue = (id: number) =>
    heapOf(
      { ...ROOT, holds: [["property", "at", 2]] },
      { id: 2, name: "heap number", type: "number", holds: [["property", "value", id]] },
      { id, name: "1798864417014", type: "string" },
    );
  const growth = growthBetween(withValue(3), withValue(4));
  expect(kinds(growth)).toEqual(["No kind of element, object, function or string grew"]);
  expect(below(OTHERS, growth)).toEqual([]);
});

it("種類は、前からある数ではなく、増えた数の多い順に並べる", () => {
  const many = (name: string, count: number, from: number) =>
    Array.from({ length: count }, (_, i) => ({ id: from + i, name, type: "object" }));
  const withAll = (...items: Item[]) =>
    heapOf({ ...ROOT, holds: holdsAll(...items.map(({ id }) => id)) }, ...items);
  const was = withAll(...many("Old", 9, 10), ...many("Few", 1, 30));
  const after = withAll(...many("Old", 10, 10), ...many("Few", 4, 30));
  expect(kinds(growthBetween(was, after))).toEqual(["+3 Few (1 → 4)", "+1 Old (9 → 10)"]);
});

it("開発者ツールからの道は、短くても、ほかの道で届くものには使わない", () => {
  const after = heapOf(
    {
      ...ROOT,
      holds: [
        ["property", "1 / DevTools console", 3],
        ["property", "2 / DevTools console", 5],
        ["property", "window", 2],
      ],
    },
    { id: 2, name: "Window", holds: [["property", "kept", 4]] },
    { id: 3, name: "InjectedScript", type: "object", holds: [["property", "document", 4]] },
    { id: 4, name: "Array", type: "object", holds: [["element", 0, 6]] },
    { id: 5, name: "<input>" },
    { id: 6, name: "<li>" },
  );
  expect(below(ELEMENTS, growthBetween(before, after))).toEqual([
    "- 1: window: Window → kept: Array → <li>",
    "- 1: 2 / DevTools console: <input>",
  ]);
});

// 種類も、持つ所も違う要素を、count 個持つもの
const withKinds = (count: number) => {
  const letters = Array.from({ length: count }, (_, i) => String.fromCharCode(97 + i));
  return heapOf(
    { ...ROOT, holds: letters.map((letter, i) => ["property", letter, i + 3]) },
    ...letters.map((letter, i) => ({
      id: i + 3,
      name: `<x-${letter} class="${"長".repeat(80)}">`,
    })),
  );
};

it("種類は15個、道は5本までを出し、残りの数を言う。長い名前は60文字で切る", () => {
  const growth = growthBetween(before, withKinds(17));
  expect(kinds(growth)).toHaveLength(16);
  expect(kinds(growth).at(-1)).toBe("and 2 more kinds");
  const ways = below(ELEMENTS, growth);
  expect(ways).toHaveLength(6);
  expect(ways[0]).toBe(`- 1: a: <x-a class="${"長".repeat(48)}`);
  expect(ways.at(-1)).toBe("and 12 more ways");
});

it("道の数は変えられ、残りがなければ、何も言わない", () => {
  const growth = growthBetween(before, withKinds(15), 15);
  expect(kinds(growth)).toHaveLength(15);
  expect(below(ELEMENTS, growth)).toHaveLength(15);
  expect(growth).not.toContain("more");
});

it("スナップショットに、読む項目がなければ投げる", () => {
  const meta = { node_fields: ["type"], node_types: [[]], edge_fields: [], edge_types: [[]] };
  // 形の違うものを渡す
  const snapshot = { snapshot: { meta }, nodes: [], edges: [], strings: [] } as unknown as Snapshot;
  expect(() => readHeap(snapshot)).toThrow('The heap snapshot has no field "name"');
});
