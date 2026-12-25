// Service Worker。アプリ本体を端末にキャッシュし、オフラインでも開けるようにする。
// 画面を閉じた後も、つながったら送信待ちを送る(Background Sync)
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
  type PrecacheEntry,
} from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { waitsForUser } from "#shared/api";
import { SKIP_WAITING } from "#shared/build";
import { reopenAfterYielding } from "#shared/db";
import { SYNC_TAG, sendAll } from "#shared/send";

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (PrecacheEntry | string)[] };

reopenAfterYielding();

// ビルド時に vite-plugin-pwa が差し込んだファイルの一覧(HTML・JS・CSS・アイコン)を、
// インストールのときにキャッシュし、以後はキャッシュから返す(ネットワークを待たない)
precacheAndRoute(self.__WB_MANIFEST);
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

// ブラウザに起こされたら、送信待ちを送る(頼むのは画面の src/lib/sync/sync.ts)。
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

// 新しい版は、入れた後も、古い版の画面が全て閉じるまで待つ(ブラウザの決まり)。
// 画面の更新ボタン(src/lib/sync/update.ts)に頼まれたら、待たずに交代する。交代した後、頼んだ画面は読み込み直す
self.addEventListener("message", (event) => {
  if (event.data === SKIP_WAITING) void self.skipWaiting();
});
