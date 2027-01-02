// index.html に、入口(src/main.ts)が動いてから取りに行くファイルも、先に取りに行く行を足す(vite.config.ts から使う)。
// 入口は、端末に保存できると確かめてからアプリを読み込む。取りに行くのも確かめた後にすると、初めて開いたときに、
// サインイン画面が出るのが、サーバとの1往復だけ遅れるため。ここで始めるのは取りに行くことだけで、動かすのは確かめた後。
// Vite の build.modulePreload.resolveDependencies は使えない。index.html には、入口が import() を使わずに取り込むもの(その先も)の名前しか渡されず、
// アプリのファイルの名前(中身から決まる)が分からないため
import type { Plugin } from "vite";

// アプリの中で、使うときにだけ読み込むもの(画像の拡大表示等)は、先に取りに行かない
export function preloadApp(): Plugin {
  return {
    name: "preload-app",
    // 開発用のサーバでは、bundle も chunk もない(まとめないため)
    transformIndexHtml(html, { bundle, chunk }) {
      const files = new Set(chunk?.dynamicImports);
      // 取り込むファイルも足す。回している間に足したものも、続けて回る
      for (const file of files) {
        const output = bundle?.[file];
        if (output?.type === "chunk") for (const imported of output.imports) files.add(imported);
      }
      return (
        [...files]
          // Vite がもう書いたもの(入口と、入口が import() を使わずに取り込むもの。その先も)は除く
          .filter((file) => !html.includes(`"/${file}"`))
          .map((file) => ({
            tag: "link",
            attrs: { rel: "modulepreload", crossorigin: true, href: `/${file}` },
            injectTo: "head" as const,
          }))
      );
    },
  };
}
