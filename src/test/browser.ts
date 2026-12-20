import { SIGNED_IN, SIGNED_IN_KEY } from "../lib/auth/signed-in-mark";
// 端末の結合テストで使う、ブラウザの仕組みの代わり。画面のファイルは読み込んだときにこれらを使うため、読み込む前に置く
import { expect, vi } from "vitest";

// 差し替える前の、本物のロック(Web Locks)
const { locks } = navigator;

// ロックの名前の頭に、テストの名前を付ける(同じテストのタブ同士は、同じロックになる)。
// 本物のロックは同じプロセスに残り、前のテストが持ったまま終わったロックを、後のテストが待たないように
const testLocks = {
  request: (name: string, ...rest: unknown[]) =>
    (locks.request as (...args: unknown[]) => Promise<unknown>)(
      `${expect.getState().currentTestName}:${name}`,
      ...rest,
    ),
  // このテストのロックだけを、頭に付けた名前を外して返す
  query: async (): Promise<LockManagerSnapshot> => {
    const prefix = `${expect.getState().currentTestName}:`;
    const { held = [], pending = [] } = await locks.query();
    const ofTest = (list: LockInfo[]) =>
      list.flatMap((lock) =>
        lock.name?.startsWith(prefix) ? [{ ...lock, name: lock.name.slice(prefix.length) }] : [],
      );
    return { held: ofTest(held), pending: ofTest(pending) };
  },
};

export type BrowserOptions = {
  // この端末でサインインしたことがあるか(localStorage の印)
  signedIn?: boolean;
  // ブラウザがオンラインと見ているか(navigator.onLine)
  onLine?: boolean;
  // 画面が表にあるか(document.visibilityState)
  visible?: boolean;
  // navigator.serviceWorker。省くと、Service Worker のないブラウザになる
  serviceWorker?: unknown;
};

export type Browser = ReturnType<typeof stubBrowser>;

export function stubBrowser({
  signedIn = true,
  onLine = true,
  visible = true,
  serviceWorker,
}: BrowserOptions = {}) {
  const stored = new Map(signedIn ? [[SIGNED_IN_KEY, SIGNED_IN]] : []);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  });

  // 画面(document)の代わり。表か裏か(visibilityState)と、その切り替えの知らせを持つ
  const page = Object.assign(new EventTarget(), {
    visibilityState: (visible ? "visible" : "hidden") as DocumentVisibilityState,
  });
  vi.stubGlobal("document", page);

  // window の代わり。オンライン・オフライン・ウィンドウを選んだ(focus)・画面を離れる(pagehide)の知らせを送るのに使う
  const windowEvents = new EventTarget();
  vi.stubGlobal("addEventListener", windowEvents.addEventListener.bind(windowEvents));

  // ロックは、本物をテストごとに分けて渡す
  vi.stubGlobal("navigator", {
    onLine,
    locks: testLocks,
    ...(serviceWorker !== undefined && { serviceWorker }),
  });

  // ほかのタブへの知らせ(BroadcastChannel)の代わり。送った知らせを覚え、ほかのタブからの知らせを届けられる。
  // 本物では、前のテストで読み込んだものの通り道も同じプロセスに残っていて、知らせが届いてしまう(テスト同士が混ざる)ため、代わりを置く
  const posted: unknown[] = [];
  const channels: EventTarget[] = [];
  vi.stubGlobal(
    "BroadcastChannel",
    class extends EventTarget {
      constructor() {
        super();
        channels.push(this);
      }
      postMessage(data: unknown) {
        posted.push(data);
      }
    },
  );

  return {
    // 画面を表・裏に切り替え、その知らせを送る
    setVisibility(state: DocumentVisibilityState): void {
      page.visibilityState = state;
      page.dispatchEvent(new Event("visibilitychange"));
    },
    // window の知らせ(online・offline・focus・pagehide)を送る
    dispatch(type: string): void {
      windowEvents.dispatchEvent(new Event(type));
    },
    // ほかのタブが localStorage の key を変えた知らせ(storage)を送る(Node.js には StorageEvent がないため、ふつうの Event に値を持たせる)
    storageChanged(
      key: string,
      {
        oldValue = null,
        newValue = null,
      }: { oldValue?: string | null; newValue?: string | null } = {},
    ): void {
      windowEvents.dispatchEvent(Object.assign(new Event("storage"), { key, oldValue, newValue }));
    },
    otherTabs: {
      // このタブが、ほかのタブに送った知らせ
      posted,
      // ほかのタブからの知らせを届ける
      send(data: unknown): void {
        for (const channel of channels)
          channel.dispatchEvent(new MessageEvent("message", { data }));
      },
    },
  };
}
