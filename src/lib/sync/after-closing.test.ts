import { describe, expect, it, vi } from "vitest";
import { SEND_LEFT } from "#shared/send";
import { silenceErrors } from "#shared/test/console";
import { stubBrowser, type BrowserOptions } from "../../test/browser";
import { requestBackgroundSync, sendLeftOnClosing } from "./after-closing";

// 本物の shared/send は、読み込むだけで端末の保存(IndexedDB)を開くため、合図の名前だけにする
vi.mock("#shared/send", () => ({ SEND_LEFT: "send-left", SYNC_TAG: "outbox" }));

function open({ maySend = true, ...options }: BrowserOptions & { maySend?: boolean } = {}) {
  const postMessage = vi.fn<(message: unknown) => void>();
  const browser = stubBrowser({ serviceWorker: { controller: { postMessage } }, ...options });
  sendLeftOnClosing(() => maySend);
  return { browser, postMessage };
}

it("閉じるときに、画面が裏に回ってから頼む(先に頼むと、空にしたカードの削除が間に合わないため)", () => {
  const { browser, postMessage } = open();
  browser.dispatch("pagehide");
  expect(postMessage).not.toHaveBeenCalled();
  browser.setVisibility("hidden");
  expect(postMessage).toHaveBeenCalledExactlyOnceWith(SEND_LEFT);
});

it("裏にある画面を閉じるときは、裏に回る知らせが来ないため、すぐ頼む", () => {
  const { browser, postMessage } = open({ visible: false });
  browser.dispatch("pagehide");
  expect(postMessage).toHaveBeenCalledExactlyOnceWith(SEND_LEFT);
});

it("裏に回っただけなら、頼まない。閉じかけて戻ってきた後も同じ", () => {
  const { browser, postMessage } = open();
  browser.setVisibility("hidden");
  expect(postMessage).not.toHaveBeenCalled();
  browser.setVisibility("visible");
  browser.dispatch("pagehide");
  browser.setVisibility("hidden");
  browser.setVisibility("visible");
  postMessage.mockClear();
  browser.setVisibility("hidden");
  expect(postMessage).not.toHaveBeenCalled();
});

it("送れない間・サインアウトの間は、頼まない", () => {
  const { browser, postMessage } = open({ maySend: false });
  browser.dispatch("pagehide");
  browser.setVisibility("hidden");
  expect(postMessage).not.toHaveBeenCalled();
});

it.each([
  ["Service Worker のないブラウザ", undefined],
  ["Service Worker がまだ受け持っていない画面", { controller: null }],
])("%sでは、何もしない", (_, serviceWorker) => {
  stubBrowser({ visible: false, serviceWorker });
  // 知らせを受ける処理を、直接呼ぶ(dispatchEvent は、その中で投げられたエラーを投げない)
  let leave: (() => void) | undefined;
  vi.stubGlobal("addEventListener", (_type: string, listener: () => void) => (leave = listener));
  sendLeftOnClosing(() => true);
  expect(leave).toBeDefined();
  expect(leave).not.toThrow();
});

describe("Background Sync を頼む", () => {
  // 頼んで、記録されたエラーを返す
  async function request(serviceWorker?: unknown) {
    const error = silenceErrors();
    stubBrowser({ serviceWorker });
    requestBackgroundSync();
    await new Promise((resolve) => setTimeout(resolve));
    return error.mock.calls.flat();
  }
  const failing = (failure: Error) => ({
    ready: Promise.resolve({ sync: { register: () => Promise.reject(failure) } }),
  });

  it("許可されていないブラウザ(Brave)では、エラーを出さない。ほかのエラーは記録する", async () => {
    expect(await request(failing(new DOMException("denied", "NotAllowedError")))).toEqual([]);
    const failure = new DOMException("unexpected", "InvalidAccessError");
    expect(await request(failing(failure))).toEqual([failure]);
  });

  it.each([
    ["Background Sync のないブラウザ(iPhone・Firefox)", { ready: Promise.resolve({}) }],
    ["Service Worker のないブラウザ", undefined],
  ])("%sでは、エラーを出さない", async (_, serviceWorker) => {
    expect(await request(serviceWorker)).toEqual([]);
  });
});
