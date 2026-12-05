// Service Worker。アプリ本体を端末にキャッシュし、オフラインでも開けるようにする。
// 画面を閉じた後も、つながったら送信待ちを送る(Background Sync)
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
  type PrecacheEntry,
} from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { UnauthorizedError } from '../src/lib/shared/api'
import { SYNC_TAG, sendAll } from '../src/lib/shared/send'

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

// ブラウザに起こされたら、送信待ちを送る(頼むのは画面の src/lib/sync/sync.ts)。
// 失敗したら(500等・通信の失敗)、ブラウザが間を空けて何度か起こし直す。
// ログインが要るとき(401)は起こし直しても送れないため、失敗にしない(送信待ちは残り、ログインした後に画面が送る)
self.addEventListener('sync', (event) => {
  if (event.tag !== SYNC_TAG) return
  event.waitUntil(
    sendAll().catch((error: unknown) => {
      if (!(error instanceof UnauthorizedError)) throw error
    }),
  )
})
