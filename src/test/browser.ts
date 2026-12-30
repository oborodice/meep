import { SIGNED_IN, SIGNED_IN_KEY } from "../lib/auth/signed-in-mark";
// 端末の結合テストで使う、ブラウザの仕組みの代わり。画面のファイルは読み込んだときにこれらを使うため、読み込む前に置く
import { vi } from "vitest";
import { testLocks } from "#shared/test/locks";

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

  // 画面(document)の代わり。表か裏か(visibilityState)と、その切り替えの知らせを持つ。要素は1つもない(dialog を探しても、ない)
  const page = Object.assign(new EventTarget(), {
    visibilityState: (visible ? "visible" : "hidden") as DocumentVisibilityState,
    querySelectorAll: () => [],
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
  // 本物と同じく、このタブで開いている同じ名前のほかの通り道にも、後から届く(setTimeout は偽の時計が止めるため使わない)。
  // 本物では、前のテストで読み込んだものの通り道も同じプロセスに残っていて、知らせが届いてしまう(テスト同士が混ざる)ため、代わりを置く
  const posted: unknown[] = [];
  const postedByName = new Map<string, unknown[]>();
  const channels = new Set<EventTarget & { name: string }>();
  vi.stubGlobal(
    "BroadcastChannel",
    class extends EventTarget {
      readonly name: string;
      constructor(name: string) {
        super();
        this.name = name;
        channels.add(this);
      }
      postMessage(data: unknown) {
        posted.push(data);
        postedByName.set(this.name, [...(postedByName.get(this.name) ?? []), data]);
        const others = [...channels].filter((other) => other !== this && other.name === this.name);
        queueMicrotask(() => {
          for (const other of others) other.dispatchEvent(new MessageEvent("message", { data }));
        });
      }
      close() {
        channels.delete(this);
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
      // そのうち、name の通り道に送ったもの
      postedTo: (name: string): unknown[] => postedByName.get(name) ?? [],
      // ほかのタブからの知らせを届ける。name は通り道の名前(省くと、開いている全ての通り道に届ける)
      send(data: unknown, name?: string): void {
        for (const channel of channels)
          if (name === undefined || channel.name === name)
            channel.dispatchEvent(new MessageEvent("message", { data }));
      },
    },
  };
}
