// 画面とサーバの版の印。ビルドのたびに作り直し(vite.config.ts の define)、画面・Service Worker・サーバに同じ値が入る。
// 画面は画面用の API を呼ぶたびにこれを送り(BUILD_HEADER)、サーバは自分の値と違えば 409 を返す。
// 端末に残った古い画面が、形の変わった API に送って、書いたメモが断られて捨てられないようにするため
declare const __BUILD_ID__: string;
export const BUILD_ID: string = __BUILD_ID__;

export const BUILD_HEADER = "x-meep-build";

// 版の印が違うときに、サーバが返す状態コード(画面が古い)。サーバも画面も、数字ではなくこれを使う
export const OUTDATED_STATUS = 409;

// 画面が、待っている新しい Service Worker に「すぐ交代して」と頼む知らせ(src/lib/sync/update.ts から sw/sw.ts へ)。
// 古い版の画面が、新しい版の Service Worker にこの文字列のまま送るため、値だけでなく、形も変えない(オブジェクトに包む等)
export const SKIP_WAITING = "skip-waiting";
