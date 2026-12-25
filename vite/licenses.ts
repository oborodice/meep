// 配るアプリに入るパッケージのライセンスの文を、1つのファイルにまとめる(vite.config.ts から使う)。
// 配るときに、著作権とライセンスの文を付けることが条件のため。
// Vite の build.license は使わない。画面の JS しか見ず、CSS・Service Worker・WebAssembly に入る分が抜けるため
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";

type Lockfile = {
  packages: Record<string, { version: string; license?: string; dev?: boolean }>;
};

// ライセンスの文が入っていないパッケージと、代わりに同じ文を取ってくるパッケージ
const TEXT_FROM: Record<string, string> = {
  // 同じリポジトリ(honojs/middleware)で作られている
  "@hono/zod-validator": "@hono/zod-openapi",
  // Apache-2.0 の文は、どのパッケージでも同じ(違うのは APPENDIX の著作権の行だけ)
  "drizzle-orm": "wasm-feature-detect",
};
// Apache-2.0 の文の、条件の後に付く、使い方の説明。取ってきた先の著作権の行が入るため、ここから後は載せない
const APACHE_APPENDIX = "APPENDIX: How to apply the Apache License";
// ライセンスの文が入っておらず、配る物にも入らないパッケージ(Svelte のコンパイラだけが使う)。文がなくても、ビルドを止めない
const NO_TEXT_NEEDED = ["is-reference", "locate-character"];

// ライセンスの文のファイルの、パッケージのフォルダからの道のり。LICENSES フォルダ(ライセンスごとに MIT.txt 等を置く形)の中は、どの名前でも
const LICENSE_FILE = /(^|\/)((licen[cs]e|copying|notice)[^/]*|licen[cs]es\/.+)$/i;
// そのうち、パッケージ自身のライセンスの文。NOTICE や、下のフォルダにある取り込んだ物の分だけでは、足りない
const OWN_LICENSE = /^((licen[cs]e|copying)[^/]*|licen[cs]es\/.+)$/i;

// パッケージのフォルダの中の、ライセンスの文。中に取り込んだ物の分(libwebp 等)が下のフォルダにあることもあるため、奥まで探す
// (node_modules の中は別のパッケージなので、除く)
function licenseFiles(dir: string): { path: string; text: string }[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((path) => LICENSE_FILE.test(path) && !path.includes("node_modules"))
    .filter((path) => statSync(join(dir, path)).isFile())
    .map((path) => ({ path, text: readFileSync(join(dir, path), "utf8").trim() }))
    .filter(({ text }) => text !== "");
}

const before = (text: string, mark: string) => text.split(mark)[0]!.trim();

// パッケージの見出しの下に載せる文。載せる文が見つからなければ、ビルドを止める
function sectionTexts(root: string, path: string, name: string): string[] {
  const files = licenseFiles(join(root, path));
  const texts = files.map(({ text }) => text);
  if (files.some((file) => OWN_LICENSE.test(file.path))) return texts;
  if (NO_TEXT_NEEDED.includes(name)) return texts;
  const from = TEXT_FROM[name];
  const source = from && join(root, "node_modules", from);
  const inSource = source && existsSync(source) ? licenseFiles(source) : [];
  const borrowed = inSource.filter((file) => OWN_LICENSE.test(file.path));
  if (borrowed.length === 0) {
    throw new Error(
      `No license text for ${name}: in vite/licenses.ts, name an installed package that has the same text in TEXT_FROM, or add ${name} to NO_TEXT_NEEDED when none of its code is shipped`,
    );
  }
  return [
    `(The package comes without a license text; this one is from ${from}.)`,
    ...borrowed.map(({ text }) => before(text, APACHE_APPENDIX)),
    ...texts,
  ];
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
            ...sectionTexts(root, path, name),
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
