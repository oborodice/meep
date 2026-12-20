// この端末でサインインしたことがあるかの印(localStorage のキーと値)。
// 読み込んだだけで何もしないファイルに分ける(テストの補助が、サインインの状態を読み込まずに使えるように)
export const SIGNED_IN_KEY = "meep:signed-in";
// サインインした
export const SIGNED_IN = "1";
// 401 を受けた(消すとサインアウトと見分けられないため、別の値にする。session.svelte.ts)
export const EXPIRED = "expired";
