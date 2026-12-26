import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useFakeTimeouts } from "#shared/test/fake-timeouts";
import { fakeMemos, resetMemos } from "../../test/fake-memos.svelte";
import { fakeSession, resetSession } from "../../test/fake-session.svelte";
import { fakeSyncStatus, resetSyncStatus } from "../../test/fake-sync-status.svelte";
import { watch } from "../../test/watch.svelte";
import { firstReceipt, RECEIVING_DELAY_MS } from "./first-receipt.svelte";

vi.mock("../memos/memos.svelte", async () => ({
  memos: (await import("../../test/fake-memos.svelte")).fakeMemos,
}));
vi.mock("../auth/session.svelte", async () => ({
  session: (await import("../../test/fake-session.svelte")).fakeSession,
}));
vi.mock("./sync-status.svelte", async () => ({
  syncStatus: (await import("../../test/fake-sync-status.svelte")).fakeSyncStatus,
}));

// 始めは、一度も受け取り終えていない端末で、受け取り始めたところ
beforeEach(() => {
  resetMemos();
  resetSession();
  resetSyncStatus();
  // 前のテストの様子を残さない
  flushSync();
  useFakeTimeouts();
  fakeMemos.received = false;
  fakeSyncStatus.receiving = true;
  flushSync();
});

function set(state: Partial<typeof fakeSyncStatus>): void {
  Object.assign(fakeSyncStatus, state);
  flushSync();
}

function pass(ms = RECEIVING_DELAY_MS): void {
  vi.advanceTimersByTime(ms);
  flushSync();
}

describe("知らせに出すこと(state)", () => {
  it("しばらくかかったときだけ、受け取っているとする(すぐ終わるときに、一瞬出ないように)", () => {
    pass(RECEIVING_DELAY_MS - 1);
    expect(firstReceipt.state).toBeNull();
    pass(1);
    expect(firstReceipt.state).toBe("receiving");
    fakeMemos.received = true;
    expect(firstReceipt.state).toBeNull();
  });

  it("失敗したら待たずに伝え、受け取り直しが長くかかっても、続きを受け取れるまで変えない(受け取り直すたびに、読み上げないように)", () => {
    set({ receiving: false, receiveFailing: true });
    expect(firstReceipt.state).toBe("failing");
    set({ receiving: true });
    pass();
    expect(firstReceipt.state).toBe("failing");
  });

  it.each([
    ["失敗した後に、続きをすぐ受け取れた", { receiveFailing: true }, { receiveFailing: false }],
    ["オフラインから戻った", { online: false }, { online: true }],
  ])("%sら、待たずに、ボタンと同時に出す(間で消えないように)", (_, before, after) => {
    set(before);
    expect(firstReceipt.state).not.toBeNull();
    set(after);
    expect(firstReceipt.state).toBe("receiving");
    expect(firstReceipt.busy).toBe(true);
  });

  it("オフラインなら、失敗した後でも、オフラインとする", () => {
    set({ online: false, receiveFailing: true });
    expect(firstReceipt.state).toBe("offline");
  });

  it("端末から読み終えるまでは、何も伝えない(前に受け取り終えたかが、まだ分からないため)", () => {
    fakeMemos.loaded = false;
    set({ online: false });
    expect(firstReceipt.state).toBeNull();
    fakeMemos.loaded = true;
    expect(firstReceipt.state).toBe("offline");
  });

  it("サインインが要る間は何も伝えず、サインインしたら待ち直す(サインインした直後に、一瞬出ないように)", () => {
    pass();
    fakeSession.signInRequired = true;
    flushSync();
    expect(firstReceipt.state).toBeNull();
    pass();
    fakeSession.signInRequired = false;
    flushSync();
    expect(firstReceipt.state).toBeNull();
    pass();
    expect(firstReceipt.state).toBe("receiving");
  });
});

describe("同期ボタンを、同期している見た目にするか(busy)", () => {
  it("知らせと同時に始め、受け取り終えたらやめる", () => {
    pass(RECEIVING_DELAY_MS - 1);
    expect(firstReceipt.busy).toBe(false);
    pass(1);
    expect(firstReceipt.busy).toBe(true);
    fakeMemos.received = true;
    expect(firstReceipt.busy).toBe(false);
  });

  it("失敗して次を待つ間はしない。受け取り直しは、長くかかったときだけする(すぐ失敗するときに、ちらつかないように)", () => {
    set({ receiving: false, receiveFailing: true });
    // 待っていた時間は、次の受け取り直しの長さに数えない
    pass();
    const seen = watch(() => firstReceipt.busy);
    set({ receiving: true });
    expect(seen.at(-1)).toBe(false);
    pass();
    expect(seen.at(-1)).toBe(true);
    set({ receiving: false });
    expect(seen.at(-1)).toBe(false);
    set({ receiving: true });
    expect(seen.at(-1)).toBe(false);
  });

  it("オフラインの間はしない", () => {
    pass();
    set({ online: false });
    expect(firstReceipt.busy).toBe(false);
  });

  it("続きをまだ受け取り始めていない間はしない(知らせは、間で消えないように出しておく)", () => {
    pass();
    set({ receiving: false });
    expect(firstReceipt.busy).toBe(false);
    expect(firstReceipt.state).toBe("receiving");
  });

  it("受け取り終えた後の受け取りでは、長くかかってもしない", () => {
    fakeMemos.received = true;
    flushSync();
    pass();
    expect(firstReceipt.busy).toBe(false);
  });
});
