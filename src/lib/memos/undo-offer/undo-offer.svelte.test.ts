import { beforeEach, expect, it, vi } from "vitest";
import { useFakeClock } from "../../../test/clock";
import { flushSync, watch } from "../../../test/watch.svelte";
import { UNDO_OFFER_MS, UndoOffer } from "./undo-offer.svelte";

function create() {
  const onexpire = vi.fn();
  return { offer: new UndoOffer<string>(onexpire), onexpire };
}

beforeEach(() => {
  useFakeClock();
});

it("出したものを、時間が過ぎるまで持ち、過ぎたら消して、1度だけ知らせる", () => {
  const { offer, onexpire } = create();
  expect(offer.offered).toBeNull();
  offer.show("a");
  vi.advanceTimersByTime(UNDO_OFFER_MS - 1);
  expect(offer.offered).toBe("a");
  expect(onexpire).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(offer.offered).toBeNull();
  vi.advanceTimersByTime(UNDO_OFFER_MS);
  expect(onexpire).toHaveBeenCalledOnce();
});

it("知らせるときには、もう消えている(知らせを受けた側が、出し終えたかを確かめるため)", () => {
  const seen: (string | null)[] = [];
  const offer: UndoOffer<string> = new UndoOffer(() => seen.push(offer.offered));
  offer.show("a");
  vi.advanceTimersByTime(UNDO_OFFER_MS);
  expect(seen).toEqual([null]);
});

it("時間を待たずに消したら、時間が過ぎても知らせない", () => {
  const { offer, onexpire } = create();
  offer.show("a");
  offer.end();
  expect(offer.offered).toBeNull();
  vi.advanceTimersByTime(UNDO_OFFER_MS);
  expect(onexpire).not.toHaveBeenCalled();
});

it("止めている間は消えない。止めるのをやめたら、初めから数え直す", () => {
  const { offer } = create();
  offer.show("a");
  vi.advanceTimersByTime(UNDO_OFFER_MS - 1);
  offer.hold();
  vi.advanceTimersByTime(UNDO_OFFER_MS);
  expect(offer.offered).toBe("a");
  offer.release();
  vi.advanceTimersByTime(UNDO_OFFER_MS - 1);
  expect(offer.offered).toBe("a");
  vi.advanceTimersByTime(1);
  expect(offer.offered).toBeNull();
});

it("消えた後に、止めるのをやめたことが届いても、数え始めない(消えた知らせから届く)", () => {
  const { offer, onexpire } = create();
  offer.show("a");
  offer.end();
  offer.release();
  vi.advanceTimersByTime(UNDO_OFFER_MS);
  expect(onexpire).not.toHaveBeenCalled();
});

it.each([
  ["", () => {}],
  ["止めている間に", (offer: UndoOffer<string>) => offer.hold()],
])("%s続けて出したら、後のものに替え、初めから数え直す", (_, meanwhile) => {
  const { offer, onexpire } = create();
  offer.show("a");
  vi.advanceTimersByTime(UNDO_OFFER_MS - 1);
  meanwhile(offer);
  offer.show("b");
  vi.advanceTimersByTime(UNDO_OFFER_MS - 1);
  expect(offer.offered).toBe("b");
  vi.advanceTimersByTime(1);
  expect(offer.offered).toBeNull();
  expect(onexpire).toHaveBeenCalledOnce();
});

it("出した・消えたことが、画面に伝わる", () => {
  const { offer } = create();
  const seen = watch(() => offer.offered);
  offer.show("a");
  flushSync();
  vi.advanceTimersByTime(UNDO_OFFER_MS);
  flushSync();
  expect(seen).toEqual([null, "a", null]);
});
