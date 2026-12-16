// 画面とサーバーの版の印。ビルドのたびに作り直し(vite.config.ts の define)、画面・Service Worker・サーバーに同じ値が入る。
// 画面は画面用の API を呼ぶたびにこれを送り(BUILD_HEADER)、サーバーは自分の値と違えば 409 を返す。
// 端末に残った古い画面が、形の変わった API に送って、書いたメモが断られて捨てられないようにするため
declare const __BUILD_ID__: string;
export const BUILD_ID: string = __BUILD_ID__;

// 版の印を送るヘッダーの名前
export const BUILD_HEADER = "x-meep-build";

// 画面が、待っている新しい Service Worker に「すぐ交代して」と頼む知らせ(src/lib/sync/update.ts から sw/sw.ts へ)
export const SKIP_WAITING = "skip-waiting";
