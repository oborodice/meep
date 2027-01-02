import { expect, it, vi } from "vitest";
import { keepUnsaved, takeUpUnsaved } from "#shared/db";
import { getMemo, memo, saveMemoSent } from "#shared/test/memos";
import { at } from "#shared/test/time";
import { JUST_TYPED_MS, takeUpJustTyped } from "./take-up-just-typed";

const NOW = 1_000_000;

// ms 前に打って保存し終えなかった文字を残し、画面を開く
async function openAfter(
  ms: number,
  { onLine, except }: { onLine: boolean; except?: ReadonlySet<string> },
) {
  at(NOW);
  vi.stubGlobal("navigator", { onLine });
  await saveMemoSent(memo("a"));
  keepUnsaved({ store: "memos", id: "a", text: "打った文字", updatedAt: NOW - ms });
  const changed = await takeUpJustTyped("memos", except);
  return { changed, body: (await getMemo("a"))?.body };
}

it("打ってすぐ開き直したら、残した文字を重ねる", async () => {
  expect(await openAfter(JUST_TYPED_MS - 1, { onLine: true })).toEqual({
    changed: ["a"],
    body: "打った文字",
  });
});

it("時間がたっていれば、ほかの端末で直しているかもしれないため、受け取るまで重ねない", async () => {
  expect(await openAfter(JUST_TYPED_MS, { onLine: true })).toEqual({ changed: [], body: "a" });
});

it("今より少し先の時刻の文字は、時計が少し戻っただけと見て、重ねる", async () => {
  expect(await openAfter(1 - JUST_TYPED_MS, { onLine: true })).toEqual({
    changed: ["a"],
    body: "打った文字",
  });
});

it("今よりずっと先の時刻の文字は、時計が進んでいた間の古いものかもしれないため、受け取るまで重ねずに残す", async () => {
  expect(await openAfter(-JUST_TYPED_MS, { onLine: true })).toEqual({ changed: [], body: "a" });
  expect(await takeUpUnsaved("memos")).toEqual(["a"]);
});

it("打ってすぐ開き直しても、残すと決めたもの(except)は重ねない", async () => {
  expect(await openAfter(0, { onLine: true, except: new Set(["a"]) })).toEqual({
    changed: [],
    body: "a",
  });
});

it("オフラインなら受け取れないため、時間がたっていても重ねる", async () => {
  expect(await openAfter(JUST_TYPED_MS, { onLine: false })).toEqual({
    changed: ["a"],
    body: "打った文字",
  });
});
