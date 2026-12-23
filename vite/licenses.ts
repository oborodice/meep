// 配るアプリに入るパッケージのライセンスの文を、1つのファイルにまとめる(vite.config.ts から使う)。
// 配るときに、著作権とライセンスの文を付けることが条件のため。
// Vite の build.license は使わない。画面の JS しか見ず、CSS・Service Worker・WebAssembly に入る分が抜けるため
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";

type Lockfile = {
  packages: Record<string, { version: string; license?: string; dev?: boolean }>;
};

// ライセンスの文のファイルの、パッケージのフォルダからの道のり。LICENSES フォルダ(ライセンスごとに MIT.txt 等を置く形)の中は、どの名前でも
const LICENSE_FILE = /(^|\/)((licen[cs]e|copying|notice)[^/]*|licen[cs]es\/.+)$/i;

// パッケージのフォルダの中の、ライセンスの文。中に取り込んだ物の分(libwebp 等)が下のフォルダにあることもあるため、奥まで探す
// (node_modules の中は別のパッケージなので、除く)
function licenseTexts(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((path) => LICENSE_FILE.test(path) && !path.includes("node_modules"))
    .map((path) => join(dir, path))
    .filter((path) => statSync(path).isFile())
    .map((path) => readFileSync(path, "utf8").trim());
}

// root の package-lock.json にある、開発用(devDependencies)ではない全てのパッケージ(それらが使うものも)の分を、fileName に出す。
// サーバだけで使うもの等、配らないパッケージも入るが、入れるものを手で選ぶと、足したときに漏れるため、分けない
export function licenses(fileName: string, root: string): Plugin {
  return {
    name: "licenses",
    // 画面(client)にだけ出す。Worker のビルドにまで出さないように
    applyToEnvironment: (environment) => environment.name === "client",
    generateBundle() {
      const lockfile: Lockfile = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8"));
      const sections = Object.entries(lockfile.packages)
        // "" は、このアプリ自身。入れなくてよいパッケージ(optional)は、入っていないことがある
        .filter(([path, { dev }]) => path !== "" && !dev && existsSync(join(root, path)))
        .map(([path, { version, license }]) => {
          const name = path.replace(/^.*node_modules\//, "");
          return [
            `## ${name} ${version} (${license ?? "license not stated"})`,
            ...licenseTexts(join(root, path)),
          ];
        });
      this.emitFile({
        type: "asset",
        fileName,
        source: `${["# Licenses of the packages this app uses", ...sections.flat()].join("\n\n")}\n`,
      });
    },
  };
}
