import { beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import {
  addPlugins,
  createHandlerBoundToURL,
  precacheAndRoute,
  type PrecacheEntry,
} from "workbox-precaching";
import { registerRoute, type NavigationRoute } from "workbox-routing";
import { OutdatedError, UnauthorizedError } from "#shared/api";
import { SKIP_WAITING } from "#shared/build";
import { reopenAfterYielding } from "#shared/db";
import { SEND_LEFT, SYNC_TAG, sendAll } from "#shared/send";
import { sendLeft } from "./send-left";

// キャッシュの準備(workbox)は、本物の Service Worker でないと動かないため、何もしないものに置き換える。
// 画面を開くリクエストのうち、どれにキャッシュした画面を返すか(NavigationRoute)は、本物で確かめる(登録だけ置き換える)
vi.mock("workbox-precaching", () => ({
  addPlugins: vi.fn(),
  cleanupOutdatedCaches: vi.fn(),
  // 本物の NavigationRoute は、渡す処理が関数かを確かめるため、関数を返す
  createHandlerBoundToURL: vi.fn(() => () => new Response()),
  precacheAndRoute: vi.fn(),
}));
// 本物の workbox-routing は、読み込むときに self(Service Worker の全体)を見るため、先に置く(中身は beforeAll で置き直す)
vi.hoisted(() => vi.stubGlobal("self", globalThis));
vi.mock("workbox-routing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("workbox-routing")>()),
  registerRoute: vi.fn(),
}));
// 送信待ちを送る処理は、テストごとに結果を決める(送る中身は shared/send の結合テストで確かめている)。
// 本物の shared/send は、読み込むだけで端末の保存(IndexedDB)を開くため、合図の名前ごと置き換える
vi.mock("#shared/send", () => ({
  SEND_LEFT: "send-left",
  SYNC_TAG: "outbox",
  sendAll: vi.fn(),
}));
// 残したものを送る中身は、send-left.test.ts で確かめている
vi.mock("./send-left", () => ({ sendLeft: vi.fn() }));
// 端末の保存も同じく、読み込むだけで開くため置き換える(開き直す動きは shared/db/connection.ts の結合テストで確かめている)
vi.mock("#shared/db", () => ({ reopenAfterYielding: vi.fn() }));

// ビルドが差し込む、この版のファイルの一覧の代わり
const FILES: PrecacheEntry[] = [
  { url: "index.html", revision: "abc" },
  { url: "assets/start-new.js", revision: null },
];

// ブラウザの sync イベント(sw/background-sync.d.ts)のうち、Service Worker が使う分
type SyncNotice = Pick<SyncEvent, "tag" | "waitUntil">;

// ブラウザに起こされた(sync の知らせが来た)ときの処理と、画面から知らせが来たときの処理。Service Worker を読み込んだときに取り出す
let syncListener: (event: SyncNotice) => void;
let messageListener: (event: Pick<ExtendableMessageEvent, "data" | "waitUntil">) => void;
// 動き出した(activate の知らせが来た)ときの処理
let activateListener: (event: Pick<ExtendableEvent, "waitUntil">) => void;
// 処理を登録した知らせの種類。上の3つのほかに増えても、気付けるように
const listenedTypes: string[] = [];
// 取ってきた返事を、キャッシュするか決める処理(Workbox に渡したもの)
type CacheWillUpdate = NonNullable<Parameters<typeof addPlugins>[0][number]["cacheWillUpdate"]>;
let cacheWillUpdate: CacheWillUpdate;
// キャッシュするよう Workbox に渡したファイル
let precached: (PrecacheEntry | string)[];
// 画面を開くリクエストに、キャッシュから返すファイル
let servedPage: string;
// 画面を開くリクエストの扱い(登録したもの)
let navigationRoute: NavigationRoute;
// 読み込んだときに、リクエストの扱いを登録した回数
let routeCount: number;
// 読み込んだときに、譲った後も開き直すよう頼んだ回数
let reopenRequests: number;
// 待たずに交代する(skipWaiting)。呼ばれたかを確かめる
const skipWaiting = vi.fn<() => Promise<void>>();

// Service Worker を読み込むのは1度だけにする(読み込み直すと、置き換えた sendAll や UnauthorizedError が、
// テストの側と別のものになるため)。送信待ちを送る処理が self を使うのは読み込むときだけなので、置き換えはテストごとに戻されてよい
// (交代する処理・開いている画面を受け持つ処理と、画面を開くリクエストの判定は、そのときにも self を使うため、そのテストで置き直す)
beforeAll(async () => {
  vi.stubGlobal("self", {
    // 写しを渡す(受け取った側が一覧から消しても、FILES と比べて気付けるように)
    __WB_MANIFEST: [...FILES],
    addEventListener: (type: string, listener: never) => {
      listenedTypes.push(type);
      if (type === "sync") syncListener = listener;
      if (type === "message") messageListener = listener;
      if (type === "activate") activateListener = listener;
    },
  });
  await import("./sw");
  // 登録した記録は、テストごとに消されるため、読み込んだときに取っておく
  cacheWillUpdate = vi.mocked(addPlugins).mock.calls[0][0][0].cacheWillUpdate!;
  precached = vi.mocked(precacheAndRoute).mock.calls.flatMap(([files]) => files);
  servedPage = vi.mocked(createHandlerBoundToURL).mock.calls[0][0];
  navigationRoute = vi.mocked(registerRoute).mock.calls[0][0] as NavigationRoute;
  routeCount = vi.mocked(registerRoute).mock.calls.length;
  reopenRequests = vi.mocked(reopenAfterYielding).mock.calls.length;
});

// tag の知らせを送り、ブラウザに渡した処理(waitUntil)を返す。渡さなければ undefined。
// 包んで返す(async の関数から Promise をそのまま返すと、受け取る側がその結果まで待ってしまうため)
function sync(tag: string): { waited: Promise<unknown> | undefined } {
  let waited: Promise<unknown> | undefined;
  syncListener({ tag, waitUntil: (promise) => (waited = promise) });
  return { waited };
}

beforeEach(() => {
  vi.mocked(sendAll).mockResolvedValue();
});

it("読み込んだら、端末の保存を、譲った後も開き直すようにする", () => {
  expect(reopenRequests).toBe(1);
});

it("受け取る知らせは、sync・message・activate だけ(install を受け取って交代すると、新しい版が、古い版の画面が閉じるのを待たなくなるため)", () => {
  expect(listenedTypes.toSorted()).toEqual(["activate", "message", "sync"]);
});

it("この版のファイルを、全てキャッシュする(オフラインでも開けるように)", () => {
  expect(precached).toEqual(FILES);
});

describe("インストールのときに取ってきた返事", () => {
  const PAGE = "/index.html";
  const HTML = { "Content-Type": "text/html; charset=utf-8" };
  const SCRIPT = { "Content-Type": "text/javascript" };

  // path のファイルに、この返事が来たら、キャッシュするか
  async function stores(path: string, body: string, init: ResponseInit): Promise<boolean> {
    const request = new Request(new URL(path, "https://meep.example"));
    // バイト列で渡す(文字列で渡すと、Content-Type が自動で付くため)
    const response = new Response(new TextEncoder().encode(body), init);
    const stored = await cacheWillUpdate({ request, response, event: {} as never });
    // キャッシュするなら、返事をそのまま、中身を読める形で渡す
    if (stored) {
      expect(stored).toBe(response);
      expect(await stored.text()).toBe(body);
    }
    return Boolean(stored);
  }

  it.each([
    ["スクリプト", SCRIPT],
    ["種類(Content-Type)の分からないもの", undefined],
  ])("画面でないファイルに、%sが返ってきたら、キャッシュする", async (_, headers) => {
    expect(await stores("/assets/start-new.js", "start()", { headers })).toBe(true);
  });

  it.each(["/assets/start-new.js", "/theme.js"])(
    "画面でないファイル(%s)に HTML が返ってきたら、キャッシュしない(まだないファイルに、サーバが返した index.html のため)",
    async (path) => {
      expect(await stores(path, "<html></html>", { headers: HTML })).toBe(false);
    },
  );

  it.each(["/assets/start-new.js", "/theme.js"])(
    "画面でないファイル(%s)に空の返事が来たら、キャッシュしない(途中の何かが返したもののため)",
    async (path) => {
      expect(await stores(path, "", { headers: SCRIPT })).toBe(false);
    },
  );

  it("画面は、読む /assets/ のファイルが全てこの版にあれば、キャッシュする(ほかの所のファイルは、一覧になくてもよい)", async () => {
    const body = `<link href="/apple-touch-icon.png"><script src="/assets/start-new.js"></script>`;
    expect(await stores(PAGE, body, { headers: HTML })).toBe(true);
  });

  it("画面が、この版にない /assets/ のファイルを1つでも読むなら、キャッシュしない(前の版の画面のため)", async () => {
    const body = `<script src="/assets/start-new.js"></script><link rel="stylesheet" href="/assets/index-old.css">`;
    expect(await stores(PAGE, body, { headers: HTML })).toBe(false);
  });

  it("画面が /assets/ のファイルを1つも読まないなら、キャッシュしない(途中の何かが返した、Meep のものではない画面のため)", async () => {
    expect(await stores(PAGE, "<title>Error</title>", { headers: HTML })).toBe(false);
  });

  it("画面が、ほかの所の assets のファイルを読んでも、キャッシュする", async () => {
    const body = `<script src="/assets/start-new.js"></script><script src="/other/assets/x.js"></script>`;
    expect(await stores(PAGE, body, { headers: HTML })).toBe(true);
  });

  it.each([404, 500])("失敗の返事(%i)は、キャッシュしない", async (status) => {
    expect(await stores("/assets/start-new.js", "start()", { status, headers: SCRIPT })).toBe(
      false,
    );
  });
});

describe("画面を開くリクエスト", () => {
  // path へのリクエストに、キャッシュした画面(index.html)を返すか
  function servesAppFor(mode: RequestMode, path: string): boolean {
    // 判定の中でも self を見る(置き換えはテストごとに戻されるため、置き直す)
    vi.stubGlobal("self", globalThis);
    const url = new URL(path, "https://meep.example");
    // Request は mode に navigate を指定できない(ブラウザだけが作る)ため、見られる所だけを持つものにする
    const request = { mode, url: url.href } as Request;
    return Boolean(navigationRoute.match({ url, request, event: {} as never, sameOrigin: true }));
  }
  // 画面を開くリクエストなら、どうか
  const servesApp = (path: string) => servesAppFor("navigate", path);

  it("一覧のファイルのほかに扱うのは、画面を開くリクエストだけ(/api/ の画像等をキャッシュすると、サインアウトしても端末に残るため)", () => {
    expect(routeCount).toBe(1);
    expect(servesAppFor("no-cors", "/assets/start-old.js")).toBe(false);
    expect(servesAppFor("cors", "/api/app/images/i1/thumb")).toBe(false);
  });

  it("返すのは index.html(一覧にないファイルを頼むと、Workbox が断り、インストールできないため)", () => {
    expect(servedPage).toBe("index.html");
  });

  it("アプリの画面(全てのメモ・カテゴリ・ゴミ箱)には、キャッシュした画面を返す(オフラインでも開けるように)", () => {
    expect(["/", "/category/c1", "/trash"].map(servesApp)).toEqual([true, true, true]);
  });

  it("/api/ は返さず、サーバへそのまま送る(ブラウザで API の URL を直接開いたときも、API の返事が出るように)", () => {
    expect(["/api/v1/memos", "/api/app/changes"].map(servesApp)).toEqual([false, false]);
  });

  it("/api で始まるだけの画面のパスは、対象外にしない(/api/ の下だけを外す)", () => {
    expect(servesApp("/apix")).toBe(true);
  });

  it("/licenses.txt は返さず、サーバへそのまま送る(ブラウザで開いて読めるように)。似た名前のパスには、画面を返す", () => {
    expect(servesApp("/licenses.txt")).toBe(false);
    expect(["/x/licenses.txt", "/licenses-txt", "/licenses.txt/x"].map(servesApp)).toEqual([
      true,
      true,
      true,
    ]);
  });
});

describe("ブラウザに起こされたとき(sync)", () => {
  it("送信待ちを送り、送り終わるまでブラウザに待ってもらう", async () => {
    const sending = Promise.withResolvers<void>();
    vi.mocked(sendAll).mockReturnValue(sending.promise);
    const { waited } = sync(SYNC_TAG);
    expect(sendAll).toHaveBeenCalledOnce();
    let done = false;
    void waited?.then(() => (done = true));
    await new Promise((resolve) => setTimeout(resolve));
    expect(done).toBe(false);
    sending.resolve();
    await expect(waited).resolves.toBeUndefined();
  });

  it("知らない合図なら、何もしない", () => {
    const { waited } = sync("other");
    expect(sendAll).not.toHaveBeenCalled();
    expect(waited).toBeUndefined();
  });

  it.each([
    ["サインインが要る(401)", new UnauthorizedError()],
    ["画面が古い(409)", new OutdatedError()],
  ])("%sなら、失敗にしない(起こし直しても送れないため)", async (_, error) => {
    vi.mocked(sendAll).mockRejectedValue(error);
    const { waited } = sync(SYNC_TAG);
    await expect(waited).resolves.toBeUndefined();
  });

  it("ほかの失敗(500・通信の失敗等)は、失敗として返す(ブラウザに起こし直してもらうため)", async () => {
    const error = new Error("Failed to send outbox entry");
    vi.mocked(sendAll).mockRejectedValue(error);
    const { waited } = sync(SYNC_TAG);
    await expect(waited).rejects.toBe(error);
  });
});

describe("動き出したとき(activate)", () => {
  it("もう開いている画面を受け持ち、受け持つまでブラウザに待ってもらう(初めて開いた画面でも、オフラインで画像を付けられるように)", async () => {
    const claiming = Promise.withResolvers<void>();
    const claim = vi.fn(() => claiming.promise);
    vi.stubGlobal("self", { clients: { claim } });
    let waited: Promise<unknown> | undefined;
    activateListener({ waitUntil: (promise) => (waited = promise) });
    expect(claim).toHaveBeenCalledOnce();
    let done = false;
    void waited?.then(() => (done = true));
    await new Promise((resolve) => setTimeout(resolve));
    expect(done).toBe(false);
    claiming.resolve();
    await expect(waited).resolves.toBeUndefined();
  });
});

describe("画面から知らせが来たとき(message)", () => {
  // 知らせを届け、ブラウザに渡した処理(waitUntil)を返す
  function message(data: unknown): unknown {
    let waited: unknown;
    messageListener({ data, waitUntil: (promise) => (waited = promise) });
    return waited;
  }

  // 交代するときは self を使うため、テストごとに置き直す(読み込んだときの置き換えは、最初のテストの後に戻されている)
  beforeEach(() => {
    vi.stubGlobal("self", { skipWaiting });
  });

  it("交代を頼まれたら、待たずに交代する", () => {
    message(SKIP_WAITING);
    expect(skipWaiting).toHaveBeenCalledOnce();
  });

  it("画面がなくなるときに頼まれたら、残したものを送り、終わるまでブラウザに待ってもらう", () => {
    const sending = Promise.resolve();
    vi.mocked(sendLeft).mockReturnValue(sending);
    onTestFinished(() => void vi.mocked(sendLeft).mockReset());
    expect(message(SEND_LEFT)).toBe(sending);
    expect(skipWaiting).not.toHaveBeenCalled();
  });

  it("ほかの知らせなら、何もしない", () => {
    message("other");
    expect(skipWaiting).not.toHaveBeenCalled();
    expect(sendLeft).not.toHaveBeenCalled();
  });
});
