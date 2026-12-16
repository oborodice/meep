// 画面とサーバーの版の印(shared/build.ts)を、ビルドのときに作る(vite.config.ts から使う)

// 作った印を置いておく環境変数の名前
export const BUILD_ID_ENV = "MEEP_BUILD_ID";

// 印を返す。初めて呼ばれたときに、その時刻から作って環境変数に置き、以後は同じ値を返す。
// 1回のビルドの中で、vite.config.ts は何度も読み込まれる(サーバー・画面・Service Worker のビルドごと等)。
// 読み込むたびに時刻から作ると、サーバーと画面で別の印になり、どの画面もサーバーに古いと断られた(409)
// (環境変数は、同じ Node.js の中で何度読み込み直しても残る)
export function buildId(env: Record<string, string | undefined> = process.env): string {
  return (env[BUILD_ID_ENV] ??= Date.now().toString(36));
}
