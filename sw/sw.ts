// Service Worker。アプリ本体のキャッシュ(オフラインでの起動)と、Background Sync はここに足す。
// 今はまだ何もしない(インストールできるようにするために置いている)
declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: unknown }

// ビルド時に vite-plugin-pwa が、ここへキャッシュするファイルの一覧を差し込む。
// 使うのはオフラインでの起動を作るとき。今は差し込み先として参照だけしておく
void self.__WB_MANIFEST
