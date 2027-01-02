// メモリに残っているものを、2つの時点で比べ、増えたものと、それを何が持っているかを出す。使い方と読み方は ../../trying-out.md
import type { Page } from "playwright";
import { devtoolsOf } from "../../../audit/scripts/app/app.ts";

// 開発者ツールのヒープのスナップショット。数の並び(nodes・edges)は、meta の言う項目の数ごとに、1つのものを表す
export interface Snapshot {
  snapshot: {
    meta: {
      node_fields: string[];
      node_types: [string[], ...unknown[]];
      edge_fields: string[];
      edge_types: [string[], ...unknown[]];
    };
  };
  nodes: number[];
  edges: number[];
  strings: string[];
}

interface Held {
  // 同じものなら、後で撮っても同じ番号
  id: number;
  type: string;
  name: string;
  // バイト
  size: number;
  // 画面に出ているか。外れたものにも、分からないものがある
  isOnPage?: boolean;
  // 持っているもの(弱い参照は除く)。label は、持つ側から見た名前で、番号だけのときはない。at は、Heap の中の場所
  holds: { label?: string; at: number }[];
}

// 残っているもの。根が初めに来る
export type Heap = Held[];

// detachedness の値のうち、分かっているもの。0 は、分からない
const ON_PAGE = 1;
const OFF_PAGE = 2;
const isOnPage = (detachedness: number) =>
  detachedness === ON_PAGE ? true : detachedness === OFF_PAGE ? false : undefined;

// 項目の場所。ブラウザが形を変えて、なくなっていれば、何も見つからなかったと取り違えないように投げる
const placesOf = (fields: string[], wanted: string[]): number[] =>
  wanted.map((name) => {
    if (!fields.includes(name)) throw new Error(`The heap snapshot has no field "${name}"`);
    return fields.indexOf(name);
  });

export function readHeap({ snapshot: { meta }, nodes, edges, strings }: Snapshot): Heap {
  const [nodeSize, edgeSize] = [meta.node_fields.length, meta.edge_fields.length];
  const [type, name, id, size, edgeCount, detachedness] = placesOf(meta.node_fields, [
    "type",
    "name",
    "id",
    "self_size",
    "edge_count",
    "detachedness",
  ]);
  const [edgeType, label, to] = placesOf(meta.edge_fields, ["type", "name_or_index", "to_node"]);
  const heap: Heap = [];
  let edge = 0;
  for (let node = 0; node < nodes.length; node += nodeSize) {
    const holds: Held["holds"] = [];
    for (const end = edge + nodes[node + edgeCount] * edgeSize; edge < end; edge += edgeSize) {
      const kind = meta.edge_types[0][edges[edge + edgeType]];
      if (kind === "weak") continue;
      const isNumber = kind === "element" || kind === "hidden";
      holds.push({
        label: isNumber ? undefined : strings[edges[edge + label]],
        at: edges[edge + to] / nodeSize,
      });
    }
    heap.push({
      id: nodes[node + id],
      type: meta.node_types[0][nodes[node + type]],
      name: strings[nodes[node + name]] || "(no name)",
      size: nodes[node + size],
      isOnPage: isOnPage(nodes[node + detachedness]),
      holds,
    });
  }
  return heap;
}

// 残っているものを読む。スナップショットは、いらなくなったものを片付けてから撮られる
export async function takeHeap(tab: Page): Promise<Heap> {
  const devtools = await devtoolsOf(tab);
  const chunks: string[] = [];
  const keep = ({ chunk }: { chunk: string }) => void chunks.push(chunk);
  devtools.on("HeapProfiler.addHeapSnapshotChunk", keep);
  await devtools.send("HeapProfiler.takeHeapSnapshot");
  devtools.off("HeapProfiler.addHeapSnapshotChunk", keep);
  return readHeap(JSON.parse(chunks.join("")) as Snapshot);
}

// 数えるもの。配列・コード等と、ブラウザの中だけのものは、使ううちに増え、何が持つかの手がかりにならない。数は、どこにも残らない
const COUNTED = ["object", "closure", "native", "string", "concatenated string"];
const isCounted = ({ type, name }: Held) =>
  COUNTED.includes(type) && !/^(blink::|v8::|system \/)/.test(name);
const isElement = ({ type, name }: Held) => type === "native" && name.startsWith("<");
const isPageNode = (held: Held) => isElement(held) || ["Text", "Comment"].includes(held.name);
// 要素の名前には属性も、文字の名前には中身も入る。それが違っても、同じ種類として数える
const kindOf = ({ type, name }: Held) =>
  type.endsWith("string") ? "(string)" : name.replace(/^<([\w-]+)[\s\S]*$/, "<$1>");

// 持ち方の形。番号・ID・要素の属性・文字の中身だけが違う道と、同じ所を何度も通る道(next → next …)は、同じ形になる
interface Shape {
  step: string;
  before?: Shape;
  after: Map<string, Shape>;
}

// from から、held を label で持つ所まで進んだ形。もう通った所なら、そこに戻る
function shapeTo(from: Shape, held: Held, label = ""): Shape {
  const step = `${label}: ${kindOf(held)}`.replace(/[\da-f]{8}-[\da-f-]{27}|\d+/g, "#");
  for (let at: Shape | undefined = from; at; at = at.before) if (at.step === step) return at;
  const next = from.after.get(step) ?? { step, before: from, after: new Map() };
  from.after.set(step, next);
  return next;
}

// 根からそのものまでの道の、1歩
interface Way {
  held: Held;
  shape: Shape;
  // すぐ手前で持っているものと、そこでの名前。根にはない
  from?: Way;
  label?: string;
  // 画面に出ているものか、その中身。ブラウザが欄の中に作ったものは、自分が画面に出ているかを言わない
  isInPage: boolean;
}

// 開発者ツール(Playwright も)が持つもの。画面のほとんどに届くため、先に通ると、アプリが持つものも、ここが持つように見える
const isOfDevtools = ({ label = "" }: Held["holds"][number]) => label.includes("DevTools console");

// どれにも、根からの道を1本、短い順に。開発者ツールからの道は、ほかの道では届かないものにだけ
function waysFromRoot(heap: Heap): Way[] {
  const ways: Way[] = [{ held: heap[0], shape: { step: "", after: new Map() }, isInPage: false }];
  const seen = new Set([0]);
  const last: { from: Way; hold: Held["holds"][number] }[] = [];
  const add = (from: Way, { label, at }: Held["holds"][number]) => {
    if (seen.has(at)) return;
    seen.add(at);
    const held = heap[at];
    const isInPage = held.isOnPage ?? (from.isInPage && isPageNode(held));
    ways.push({ held, shape: shapeTo(from.shape, held, label), from, label, isInPage });
  };
  // 見つけたものを後ろに足しながら、近い順に見る
  for (const from of ways) {
    // 数の値は、撮るたびに新しい文字として付くため、先をたどらない
    for (const hold of from.held.type === "number" ? [] : from.held.holds) {
      if (isOfDevtools(hold)) last.push({ from, hold });
      else add(from, hold);
    }
    if (from === ways.at(-1)) last.splice(0).forEach(({ from, hold }) => add(from, hold));
  }
  return ways;
}

function countKinds(ways: Way[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { held } of ways)
    if (isCounted(held)) counts.set(kindOf(held), (counts.get(kindOf(held)) ?? 0) + 1);
  return counts;
}

// 1つのものの名前を切る所。要素の種類と、クラスの初めの方まで読める長さに選んだ
const NAME_LENGTH = 60;

function textOf(way: Way): string {
  const steps: string[] = [];
  for (let at: Way | undefined = way; at?.from; at = at.from) {
    const name = at.held.name.slice(0, NAME_LENGTH);
    steps.unshift(at.label ? `${at.label}: ${name}` : name);
  }
  return steps.join(" → ");
}

// 新しい要素が持つもの。要素と一緒に来て、一緒に去るため、要素のほかを数えるときは除く
function waysBelowNewElements(ways: Way[], isNew: (way: Way) => boolean): Set<Way> {
  const below = new Set<Way>();
  // 手前のものが先に来る
  for (const way of ways) {
    const { from } = way;
    if (!from) continue;
    const isHeldByNewElement = isElement(from.held) && isNew(from);
    if (isHeldByNewElement || below.has(from)) below.add(way);
  }
  return below;
}

interface Holder {
  way: Way;
  // この道の先にある、数えるものの数
  count: number;
}

// isWanted に合うものを、何が持っているか。多く持つ順。合うものの先にある、合うものは、その道に数える
function holdersOf(ways: Way[], isWanted: (way: Way) => boolean): Holder[] {
  const holders = new Map<Shape, Holder>();
  const holderOf = new Map<Way, Holder>();
  // 手前のものが先に来る
  for (const way of ways) {
    let holder = way.from && holderOf.get(way.from);
    const wanted = isWanted(way);
    if (!holder && wanted) {
      holder = holders.get(way.shape) ?? { way, count: 0 };
      holders.set(way.shape, holder);
    }
    if (!holder) continue;
    holderOf.set(way, holder);
    if (wanted) holder.count += 1;
  }
  return [...holders.values()].toSorted((a, b) => b.count - a.count);
}

// 出す数。読み切れる分に選び、残りの数を言う。要素の道は、ビルドしたアプリで、わざと残したもの・attach の入れた欄・取り消しの履歴の、
// どれも初めの2本に入った(2027-01-02)
const KINDS = 15;
const WAYS = 5;

const andMore = (left: number, what: string) => (left > 0 ? [`and ${left} more ${what}`] : []);
const megabytesOf = (heap: Heap) =>
  (heap.reduce((all, { size }) => all + size, 0) / 1_000_000).toFixed(1);

// 全体の大きさ、増えた種類(要素が先。多い順)、新しいものを何が持っているか(根からの道を shown 本まで)
export function growthBetween(before: Heap, after: Heap, shown = WAYS): string {
  const ways = waysFromRoot(after);
  const earlier = countKinds(waysFromRoot(before));
  const isOfElement = (kind: string) => Number(kind.startsWith("<"));
  const grown = [...countKinds(ways)]
    .map(([kind, now]) => ({ kind, now, was: earlier.get(kind) ?? 0 }))
    .filter(({ now, was }) => now > was)
    .toSorted(
      (a, b) => isOfElement(b.kind) - isOfElement(a.kind) || b.now - b.was - (a.now - a.was),
    );
  const old = new Set(before.map(({ id }) => id));
  const isNew = ({ held }: Way) => isCounted(held) && !old.has(held.id);
  const below = waysBelowNewElements(ways, isNew);
  const list = (title: string, isWanted: (way: Way) => boolean) => {
    const holders = holdersOf(ways, isWanted);
    if (holders.length === 0) return [];
    const lines = holders.slice(0, shown).map(({ way, count }) => `- ${count}: ${textOf(way)}`);
    return ["", title, ...lines, ...andMore(holders.length - shown, "ways")];
  };
  return [
    `The heap: ${megabytesOf(before)} → ${megabytesOf(after)} MB. Numbers and arrays are only in this size.`,
    "",
    ...(grown.length === 0 ? ["No kind of element, object, function or string grew"] : []),
    ...grown.slice(0, KINDS).map(({ kind, now, was }) => `+${now - was} ${kind} (${was} → ${now})`),
    ...andMore(grown.length - KINDS, "kinds"),
    ...list(
      "New elements that aren't on the page, how many, and what holds them, from the root:",
      (way) => isNew(way) && isElement(way.held) && !way.isInPage,
    ),
    ...list(
      "New things of other kinds, how many, and what holds them, from the root:",
      (way) => isNew(way) && !isPageNode(way.held) && !below.has(way),
    ),
  ].join("\n");
}
