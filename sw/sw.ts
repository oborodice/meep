// Service Worker。アプリ本体を端末にキャッシュし、オフラインでも開けるようにする
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
  type PrecacheEntry,
} from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (PrecacheEntry | string)[] }

// ビルド時に vite-plugin-pwa が差し込んだファイルの一覧(HTML・JS・CSS・アイコン)を、
// インストールのときにキャッシュし、以後はキャッシュから返す(ネットワークを待たない)
precacheAndRoute(self.__WB_MANIFEST)
// 新しい版に切り替わったら、前の版のキャッシュを消す
cleanupOutdatedCaches()

// 画面を開くリクエスト(どのURLでも)には、キャッシュした index.html を返す。
// /api/ は対象外にし、そのままサーバーへ送る(メモのデータは IndexedDB にあるため、API はキャッシュしない)
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('index.html'), {
    denylist: [/^\/api\//],
  }),
)
