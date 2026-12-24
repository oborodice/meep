import { expect, it } from "vitest";
import { disagreements, tagOf, type DeviceState } from "./agreement.ts";

const memo = (id: string, body: string, createdAt: number, trashedAt: number | null = null) => ({
  id,
  body,
  createdAt,
  trashedAt,
});
const older = memo("m1", "#1 e3", 1);
const newer = memo("m2", "#2", 2);
const trashed = memo("m3", "#3", 3, 4);
const category = { id: "c1", name: "買い物" };
const written = new Set(["#1", "#2", "#3"]);

const server = {
  memos: [older, newer, trashed].map((row) => ({ ...row, deletedAt: null })),
  categories: [{ ...category, deletedAt: null }],
};
const device = (changed: Partial<DeviceState["stored"]> = {}): DeviceState => ({
  stored: { memos: [trashed, newer, older], categories: [category], outbox: [], ...changed },
  shown: [["#2", "#1 e3"]],
});
const compare = (one: DeviceState, deleted: string[] = [], from = server) =>
  disagreements(from, [device(), one], written, new Set(deleted));

it("直しても、印は変わらない", () => {
  expect([tagOf("#1"), tagOf("#1 e3")]).toEqual(["#1", "#1"]);
});

it("行と項目の順・削除の印が違うだけなら、同じとみなす", () => {
  const reordered = { trashedAt: null, createdAt: 1, body: "#1 e3", id: "m1" };
  expect(compare(device({ memos: [reordered, newer, trashed] }))).toEqual([]);
});

it("端末だけにある・サーバだけにある・中身が違うものを、メモもカテゴリも挙げる", () => {
  const found = compare(
    device({
      memos: [{ ...older, body: "#1 e2" }, newer, trashed, memo("m4", "#4", 5)],
      categories: [],
    }),
  );
  expect(found).toEqual([
    expect.stringMatching(/^memos m1: server .*#1 e3.*, device 1 .*#1 e2/),
    expect.stringMatching(/^memos m4: server undefined, device 1 .*#4/),
    expect.stringMatching(/^categories c1: server .*買い物.*, device 1 undefined$/),
  ]);
});

it("送り残しを挙げる", () => {
  expect(compare(device({ outbox: ["m1"] }))).toEqual([`device 1 hasn't sent ["m1"]`]);
});

it("画面の並びか中身がサーバと違うタブを挙げる", () => {
  const twoTabs = {
    ...device(),
    shown: [
      ["#2", "#1 e3"],
      ["#1 e3", "#2"],
    ],
  };
  expect(compare(twoTabs)).toEqual([`device 1 tab 1 shows ["#1 e3","#2"], server ["#2","#1 e3"]`]);
});

it("書いたのにないメモと、完全に削除したのにあるメモを挙げる", () => {
  const rows = server.memos.map((row) => (row.id === "m3" ? { ...row, deletedAt: 9 } : row));
  const left = { ...server, memos: rows };
  const here = device({ memos: [older, newer] });
  expect(disagreements(left, [here], written, new Set(["#3"]))).toEqual([]);
  expect(disagreements(left, [here], written, new Set(["#2"]))).toEqual([
    "#2 came back",
    "#3 is gone",
  ]);
});
