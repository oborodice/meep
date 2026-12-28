import { expect, it, vi } from "vitest";
import { getMemo, keepUnsaved } from "#shared/db";
import { memo, saveMemoSent } from "#shared/test/memos";
import { useFakeClock } from "../../test/clock";
import { JUST_TYPED_MS, takeUpJustTyped } from "./take-up-just-typed";

const NOW = 1_000_000;

// ms 前に打って保存し終えなかった文字を残し、画面を開く
async function openAfter(ms: number, { onLine }: { onLine: boolean }) {
  useFakeClock(NOW);
  vi.stubGlobal("navigator", { onLine });
  await saveMemoSent(memo("a"));
  keepUnsaved({ store: "memos", id: "a", text: "打った文字", updatedAt: NOW - ms });
  const changed = await takeUpJustTyped("memos");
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

it("オフラインなら受け取れないため、時間がたっていても重ねる", async () => {
  expect(await openAfter(JUST_TYPED_MS, { onLine: false })).toEqual({
    changed: ["a"],
    body: "打った文字",
  });
});
