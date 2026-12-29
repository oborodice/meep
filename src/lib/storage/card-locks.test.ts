import { expect, it, vi } from "vitest";
import { testLocks } from "#shared/test/locks";
import { cardsInUse, holdCard } from "./card-locks";

it("使っているカードのメモの ID を返し、使い終えたら外す。ほかのロックは数えない", async () => {
  vi.stubGlobal("navigator", { locks: testLocks });
  void navigator.locks.request("meep-send", async () => {
    const releases = [holdCard("a"), holdCard("a"), holdCard("b")];
    expect([...(await cardsInUse())].toSorted()).toEqual(["a", "b"]);
    releases[2]();
    await vi.waitFor(async () => expect([...(await cardsInUse())]).toEqual(["a"]));
    releases[0]();
    releases[1]();
  });
  await vi.waitFor(async () => expect(await cardsInUse()).toEqual(new Set()));
});
