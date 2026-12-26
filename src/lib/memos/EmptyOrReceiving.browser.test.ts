import { beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { memo } from "#shared/test/memo";
import { fakeMemos, resetMemos } from "../../test/fake-memos.svelte";
import { fakeSyncStatus, resetSyncStatus } from "../../test/fake-sync-status.svelte";
import EmptyOrReceiving from "./EmptyOrReceiving.svelte";

vi.mock("./memos.svelte", async () => ({
  memos: (await import("../../test/fake-memos.svelte")).fakeMemos,
}));
vi.mock("../sync/sync-status.svelte", async () => ({
  syncStatus: (await import("../../test/fake-sync-status.svelte")).fakeSyncStatus,
}));

const EMPTY = "メモはありません。";
const RECEIVING = "メモを受け取っています。";
const FAILING = "メモをまだ受け取れていません。自動で再度受け取ります。";

// 出ている文言(出ていなければ null)
const message = () => document.querySelector("p")?.textContent ?? null;

beforeEach(() => {
  resetMemos();
  resetSyncStatus();
});

it("端末から読み終えるまでは、受け取り終えていなくても、何も出さない(読み込みの間に一瞬出ないように)", async () => {
  Object.assign(fakeMemos, { loaded: false, received: false });
  await render(EmptyOrReceiving, { list: [], empty: EMPTY });
  expect(message()).toBeNull();
  fakeMemos.loaded = true;
  await expect.poll(message).toBe(RECEIVING);
});

describe("受け取り終えた後", () => {
  it("メモがなければ、渡した文言を出し、あれば何も出さない(その後の受け取りに失敗していても)", async () => {
    fakeSyncStatus.receiveFailing = true;
    const { rerender } = await render(EmptyOrReceiving, { list: [], empty: EMPTY });
    expect(message()).toBe(EMPTY);
    await rerender({ list: [memo("a")] });
    expect(message()).toBeNull();
  });
});

describe("一度も受け取り終えていない間", () => {
  beforeEach(() => {
    fakeMemos.received = false;
  });

  it("ないとは言わず、受け取っていることを伝える。受け取り終えたら、選んでいた文言から選択を外さずに、渡した文言に替える", async () => {
    await render(EmptyOrReceiving, { list: [], empty: EMPTY });
    expect(message()).toBe(RECEIVING);
    const element = page.getByText(RECEIVING).element().closest("p")!;
    element.focus();

    fakeMemos.received = true;
    await expect.poll(message).toBe(EMPTY);
    expect(document.activeElement).toBe(element);
  });

  it("メモがあっても、受け取り終えるまでは出す(それで全部だと思われないように)", async () => {
    await render(EmptyOrReceiving, { list: [memo("a")], empty: EMPTY });
    expect(message()).toBe(RECEIVING);
    fakeSyncStatus.receiveFailing = true;
    await expect.poll(message).toBe(FAILING);
    fakeMemos.received = true;
    await expect.poll(message).toBeNull();
  });

  it("失敗したら、受け取れていないと伝える", async () => {
    await render(EmptyOrReceiving, { list: [], empty: EMPTY });
    fakeSyncStatus.receiveFailing = true;
    await expect.poll(message).toBe(FAILING);
  });

  it("オフラインなら、失敗した後でも、そのことを伝える", async () => {
    Object.assign(fakeSyncStatus, { online: false, receiveFailing: true });
    await render(EmptyOrReceiving, { list: [], empty: EMPTY });
    expect(message()).toBe("オフラインです。オンラインに復帰したら受け取ります。");
  });

  it("画面が古いときは、更新するまで受け取れないため、自動で受け取るとは言わない", async () => {
    Object.assign(fakeSyncStatus, { outdated: true, online: false, receiveFailing: true });
    await render(EmptyOrReceiving, { list: [], empty: EMPTY });
    expect(message()).toBe("メモをまだ受け取れていません。");
  });
});
