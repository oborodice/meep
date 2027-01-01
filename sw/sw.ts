// Service Worker。アプリ本体を端末にキャッシュし、オフラインでも開けるようにする。
// 画面を閉じた後も、残した文字と送信待ちを送る(オフラインで閉じたら、つながったときに。Background Sync)
import {
  addPlugins,
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
  type PrecacheEntry,
} from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { waitsForUser } from "#shared/api";
import { SKIP_WAITING } from "#shared/build";
import { reopenAfterYielding } from "#shared/db";
import { SEND_LEFT, SYNC_TAG, sendAll } from "#shared/send";
import { sendLeft } from "./send-left";

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: PrecacheEntry[] };

reopenAfterYielding();

// ビルド時に vite-plugin-pwa が差し込む、この版のファイルの一覧(HTML・JS・CSS・アイコン)
const files: PrecacheEntry[] = self.__WB_MANIFEST;
const fileUrls = new Set(files.map((file) => file.url));

// url のファイルとして返ってきたものが、この版のそのファイルでありうるか。デプロイの途中では、次のものが 200 で返ることがある:
// - まだないファイルに、index.html(サーバは、ない URL にも画面を返す)
// - 前の版の index.html。この版にないスクリプトを読むため、読む /assets/ のファイルが全て一覧にあるかで見分ける
//   (1つも読まない画面は、Meep のものではない)
// 名前にハッシュのないほかのファイル(theme.js 等)の、前の版のものは、ここでは見分けられない
// デプロイの途中でなくても、途中の何か(プロキシ等)が、空の 200 を返すことがある。この版に空のファイルはないため、空なら断る
async function canBeFile(url: string, response: Response): Promise<boolean> {
  if (!url.endsWith(".html")) {
    if (response.headers.get("Content-Type")?.startsWith("text/html")) return false;
    const { size } = await response.clone().blob();
    return size > 0;
  }
  const page = await response.clone().text();
  const assets = [...page.matchAll(/(?<=="\/)assets\/[\w.-]+/g)];
  return assets.length > 0 && assets.every(([asset]) => fileUrls.has(asset));
}

// 違うものをキャッシュすると、アプリが白いままになるため、断る。1つでも断ると、インストールごと失敗し、今の版が動き続ける
// (ブラウザが、後でインストールし直す。もうキャッシュしたファイルは、そのとき取り直さない)。
// ただし、名前にハッシュのあるファイルの空の返事に、本物の ETag 等が付いていると、ブラウザの HTTP キャッシュが空のまま使い回し、
// それが消えるまでインストールできない(ほかのファイルは、Workbox が HTTP キャッシュを通さずに取る)。
// 失敗の返事は Workbox も断るが、自分の cacheWillUpdate を足すと、そちらは使われなくなるため、ここで見る
addPlugins([
  {
    cacheWillUpdate: async ({ request, response }) =>
      response.ok && (await canBeFile(request.url, response)) ? response : null,
  },
]);

// 一覧のファイルを、インストールのときにキャッシュし、以後はキャッシュから返す(ネットワークを待たない)
precacheAndRoute(files);
cleanupOutdatedCaches();

// 画面を開くリクエスト(どのURLでも)には、キャッシュした index.html を返す。
// 次の2つは対象外にし、そのままサーバへ送る:
// - /api/(メモのデータは IndexedDB にあるため、API はキャッシュしない)
// - /licenses.txt(ブラウザで開いて読めるように。キャッシュしないため、オフラインでは開けない)
registerRoute(
  new NavigationRoute(createHandlerBoundToURL("index.html"), {
    denylist: [/^\/api\//, /^\/licenses\.txt$/],
  }),
);

// 動き出したら、Service Worker なしで開いている画面も受け持つ(ブラウザの決まりでは、次に読み込むまで受け持たない)。
// 端末で初めて開いた画面でも、読み込み直さずに、オフラインで画像を付けられるように(作るライブラリをキャッシュから返す)
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// ブラウザに起こされたら、送信待ちを送る(頼むのは画面の src/lib/sync/after-closing.ts)。
// 失敗したら(500等・400 以外の 4xx・通信の失敗)、ブラウザが間を空けて何度か起こし直す。
// サインインが要るとき(401)・画面が古いとき(409)は、起こし直しても送れないため、失敗にしない
// (送信待ちは残り、サインインした後・新しい版にした後に画面が送る)
self.addEventListener("sync", (event) => {
  if (event.tag !== SYNC_TAG) return;
  event.waitUntil(
    sendAll().catch((error: unknown) => {
      if (!waitsForUser(error)) throw error;
    }),
  );
});

// 画面からの知らせ。
// 新しい版は、入れた後も、古い版の画面が全て閉じるまで待つ(ブラウザの決まり)。
// 画面の更新ボタン(src/lib/sync/update.ts)に頼まれたら、待たずに交代する。交代した後、頼んだ画面は読み込み直す。
// 画面がなくなるときに頼まれたら、残したものを送る(src/lib/sync/after-closing.ts)
self.addEventListener("message", (event) => {
  if (event.data === SKIP_WAITING) void self.skipWaiting();
  if (event.data === SEND_LEFT) event.waitUntil(sendLeft());
});
