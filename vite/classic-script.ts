// src/ の TS を、モジュールではない普通のスクリプトにして、決まった名前で出す(vite.config.ts から使う)。
// 描画の前に動かしたいもの(テーマ)のため。モジュールのスクリプトは HTML を読み終えてから動き、描画に間に合わないことがある。
// 中に書くと CSP(public/_headers)で動かないため、ファイルにして index.html の head の終わりから待たせる形で読む(読む行も、ここで足す)
import { build, type Plugin, type Rolldown } from "vite";

// entry と、そこから取り込むものを、1つのスクリプトにまとめる(取り込みも、外へ出すものも残さない)
export async function bundleClassicScript(entry: string): Promise<string> {
  const result = await build({
    configFile: false,
    logLevel: "silent",
    build: { write: false, minify: true, lib: { entry, formats: ["iife"], name: "classicScript" } },
  });
  const [output] = (Array.isArray(result) ? result : [result]) as Rolldown.RolldownOutput[];
  return output!.output[0].code;
}

// 画面のビルドでは fileName のファイルとして出し、開発用のサーバでは /fileName で返す。
// index.html の head の終わりに、それを読む行を足す(ファイルの名前を、ここだけに書くように)
export function classicScript(fileName: string, entry: string): Plugin {
  return {
    name: "classic-script",
    transformIndexHtml: () => [{ tag: "script", attrs: { src: `/${fileName}` }, injectTo: "head" }],
    // 画面(client)にだけ出す。Worker のビルドにまで出さないように
    applyToEnvironment: (environment) => environment.name === "client",
    configureServer(server) {
      server.middlewares.use(`/${fileName}`, (_req, res, next) => {
        bundleClassicScript(entry).then((code) => {
          res.setHeader("content-type", "text/javascript");
          res.end(code);
        }, next);
      });
    },
    async generateBundle() {
      this.emitFile({ type: "asset", fileName, source: await bundleClassicScript(entry) });
    },
  };
}
