import { beforeEach, expect, it, vi } from "vitest";
import { withSendLock } from "#shared/send";
import { stubBrowser } from "../../test/browser";
import { advanceClock, idle, useFakeClock } from "../../test/clock";
import { gate } from "../../test/gate";

beforeEach(() => {
  useFakeClock();
  // 待っている数・持っているかと、同期の状態は、ファイルの中に持つため、テストごとに読み込み直す
  vi.resetModules();
});

async function load() {
  stubBrowser();
  return { ...(await import("./send-lock")), ...(await import("./sync-status.svelte")) };
}

// ロックを、開けるまで持つ処理。take を省くと、ほかのタブが持つ
function hold(take: typeof withSendLock = withSendLock) {
  const { opened, open } = gate();
  const held = take(() => opened);
  return {
    release: async () => {
      open();
      await held;
      await idle();
    },
  };
}

it("決まった長さを待ったら、長く待っているとし、ロックを取れたら、その中で行っている間に戻す", async () => {
  const { inSendLock, syncStatus, LONG_WAIT_MS } = await load();
  const otherTab = hold();
  const own = hold(inSendLock);
  await advanceClock(LONG_WAIT_MS - 1);
  expect(syncStatus.waitingLong).toBe(false);
  await advanceClock(1);
  expect(syncStatus.waitingLong).toBe(true);
  await otherTab.release();
  expect(syncStatus.waitingLong).toBe(false);
  await own.release();
});

it("待っている間にもう1つ待ち始めても、先に待ち始めたときから数える", async () => {
  const { inSendLock, syncStatus, LONG_WAIT_MS } = await load();
  hold();
  hold(inSendLock);
  await advanceClock(LONG_WAIT_MS - 1);
  hold(inSendLock);
  await advanceClock(1);
  expect(syncStatus.waitingLong).toBe(true);
});

it("このタブが持っている間は数えず、手放した後もほかを待っていたら、そこから数える", async () => {
  const { inSendLock, syncStatus, LONG_WAIT_MS } = await load();
  const own = hold(inSendLock);
  await idle();
  hold();
  hold(inSendLock);
  await advanceClock(LONG_WAIT_MS);
  expect(syncStatus.waitingLong).toBe(false);
  await own.release();
  await advanceClock(LONG_WAIT_MS - 1);
  expect(syncStatus.waitingLong).toBe(false);
  await advanceClock(1);
  expect(syncStatus.waitingLong).toBe(true);
});

it("2つ待っていて、1つが終わった後、残りがほかを待っていたら、また数える", async () => {
  const { inSendLock, syncStatus, LONG_WAIT_MS } = await load();
  const before = hold();
  const first = hold(inSendLock);
  const between = hold();
  const second = hold(inSendLock);
  await before.release();
  await first.release();
  await advanceClock(LONG_WAIT_MS);
  expect(syncStatus.waitingLong).toBe(true);
  await between.release();
  await second.release();
});

it("行ったことが失敗しても、次に待つときは数える。失敗はそのまま返す", async () => {
  const { inSendLock, syncStatus, LONG_WAIT_MS } = await load();
  const error = new Error("Failed to fetch");
  await expect(inSendLock(() => Promise.reject(error))).rejects.toBe(error);
  hold();
  hold(inSendLock);
  await advanceClock(LONG_WAIT_MS);
  expect(syncStatus.waitingLong).toBe(true);
});

it("待っていない間は、時間がたっても、長く待っていることにしない", async () => {
  const { inSendLock, syncStatus, LONG_WAIT_MS } = await load();
  await inSendLock(async () => {});
  await advanceClock(LONG_WAIT_MS);
  expect(syncStatus.waitingLong).toBe(false);
});
