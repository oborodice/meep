import { beforeEach, expect, it, vi } from "vitest";
import { memo, memoImage } from "#shared/test/memo";
import { useFakeClock } from "../../../test/clock";
import { RemovedImages } from "./removed-images.svelte";
import { UNDO_OFFER_MS } from "./undo-offer.svelte";

const MEMO = memo("a", "本文", { images: ["i1", "i2", "i3"].map(memoImage) });
const imageIds = (removed: RemovedImages, of = MEMO) =>
  removed.visible(of).images.map(({ id }) => id);

function create() {
  const onexpire = vi.fn();
  return { removed: new RemovedImages(onexpire), onexpire };
}

beforeEach(() => {
  useFakeClock();
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  });
});

it("外した画像を、そのメモからだけ除く。何も外していなければ、メモをそのまま返す", () => {
  const { removed } = create();
  expect(removed.visible(MEMO)).toBe(MEMO);
  removed.add("a", "i2");
  expect(imageIds(removed)).toEqual(["i1", "i3"]);
  expect(imageIds(removed, { ...MEMO, id: "b" })).toEqual(["i1", "i2", "i3"]);
  removed.clear();
  expect(removed.visible(MEMO)).toBe(MEMO);
});

it("続けて外すと足し、ほかのメモの画像を外すと、そのメモの分だけにする", () => {
  const { removed } = create();
  removed.add("a", "i2");
  removed.add("a", "i1");
  expect([removed.memoId, removed.offered]).toEqual(["a", ["i2", "i1"]]);
  removed.add("b", "x");
  expect([removed.memoId, removed.offered]).toEqual(["b", ["x"]]);
});

it("メモにもうない画像を忘れ、1つも残らなければ、全て忘れる。ほかのメモでは、忘れない", () => {
  const { removed } = create();
  removed.add("a", "i1");
  removed.add("a", "i2");
  removed.forgetLost({ ...MEMO, id: "b", images: [] });
  expect(removed.offered).toEqual(["i1", "i2"]);
  removed.forgetLost({ ...MEMO, images: [memoImage("i2")] });
  expect(removed.offered).toEqual(["i2"]);
  removed.forgetLost({ ...MEMO, images: [] });
  expect(removed.memoId).toBeNull();
});

it("時間が過ぎたら、取り消しを出すのをやめて知らせる。画像は、忘れるまで隠したまま", () => {
  const { removed, onexpire } = create();
  removed.add("a", "i2");
  vi.advanceTimersByTime(UNDO_OFFER_MS);
  expect(onexpire).toHaveBeenCalledOnce();
  expect(removed.offered).toEqual([]);
  expect(imageIds(removed)).toEqual(["i1", "i3"]);
});

it("忘れた後は、時間が過ぎても知らせない", () => {
  const { removed, onexpire } = create();
  removed.add("a", "i2");
  removed.clear();
  vi.advanceTimersByTime(UNDO_OFFER_MS);
  expect(onexpire).not.toHaveBeenCalled();
});

it("控えを、次に読み込んだページで読み、続きから隠せる(取り消しは出さない)。書き終えるまで消さない。元に戻したら、残さない", () => {
  const { removed } = create();
  removed.add("a", "i1");
  removed.add("a", "i2");
  const next = create().removed;
  expect(next.note).toEqual({ memoId: "a", ids: ["i1", "i2"] });
  next.resume(next.note!);
  expect(imageIds(next)).toEqual(["i3"]);
  expect(next.offered).toEqual([]);
  expect(next.note).not.toBeNull();
  removed.clear();
  expect(next.note).toBeNull();
});

it("そのメモの画像を書き終えたら、控えを消す。その間に続けて外した画像の控え・ほかのメモの控え(ほかのタブのもの等)は残す", () => {
  const { removed } = create();
  removed.add("a", "i1");
  removed.dropNote("a");
  removed.stopHiding();
  removed.dropNote("b");
  expect(create().removed.note).toEqual({ memoId: "a", ids: ["i1"] });
  removed.add("a", "i1");
  removed.stopHiding();
  removed.dropNote("a");
  expect(create().removed.note).toBeNull();
});

it("元に戻しても、ほかのタブが残した、ほかのメモの控えは消さない", () => {
  const { removed } = create();
  removed.add("a", "i1");
  create().removed.add("b", "x");
  removed.clear();
  expect(create().removed.note).toEqual({ memoId: "b", ids: ["x"] });
});

it("取り消しを出し終えた後に続けて外したら、後から外した分だけを元に戻し、前の分は隠したまま、控えにも残す", () => {
  const { removed } = create();
  removed.add("a", "i1");
  removed.endOffer();
  removed.add("a", "i2");
  expect(removed.offered).toEqual(["i2"]);
  expect(removed.restorable(MEMO).map(({ id }) => id)).toEqual(["i2", "i3"]);
  removed.undo();
  expect(removed.offered).toEqual([]);
  expect(imageIds(removed)).toEqual(["i2", "i3"]);
  expect(create().removed.note).toEqual({ memoId: "a", ids: ["i1"] });
});

it("外した画像の一部がメモからなくなったら、止めていても、時間を数え直す(出し直した知らせは、止めたことを知らないため)", () => {
  const { removed, onexpire } = create();
  removed.add("a", "i1");
  removed.add("a", "i2");
  removed.hold();
  removed.forgetLost(memo("a", "本文", { images: ["i2", "i3"].map(memoImage) }));
  vi.advanceTimersByTime(UNDO_OFFER_MS);
  expect(onexpire).toHaveBeenCalledOnce();
});

it("取り消しを出し終えた画像と、出している画像の一部がメモからなくなっても、出し終えた分の取り消しは、また出さない", () => {
  const { removed } = create();
  removed.add("a", "i1");
  removed.endOffer();
  removed.add("a", "i2");
  removed.add("a", "i3");
  removed.forgetLost(memo("a", "本文", { images: ["i1", "i2"].map(memoImage) }));
  expect(removed.offered).toEqual(["i2"]);
});

it("取り消しを出している画像だけがメモからなくなったら、取り消しを消し、時間が過ぎても知らせない", () => {
  const { removed, onexpire } = create();
  removed.add("a", "i1");
  removed.endOffer();
  removed.add("a", "i2");
  removed.forgetLost(memo("a", "本文", { images: ["i1", "i3"].map(memoImage) }));
  expect(removed.offered).toEqual([]);
  vi.advanceTimersByTime(UNDO_OFFER_MS);
  expect(onexpire).not.toHaveBeenCalled();
});

it("ブラウザが localStorage を止めていても、外せる。壊れた控えは、ないものとする", () => {
  localStorage.setItem("meep:removed-images", "{");
  expect(create().removed.note).toBeNull();
  const blocked = () => {
    throw new Error("blocked");
  };
  vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked, removeItem: blocked });
  const { removed } = create();
  removed.add("a", "i2");
  expect(imageIds(removed)).toEqual(["i1", "i3"]);
  expect(removed.note).toBeNull();
});
