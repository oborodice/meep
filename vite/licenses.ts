// 配るアプリに入るパッケージのライセンスの文を、1つのファイルにまとめる(vite.config.ts から使う)。
// 配るときに、著作権とライセンスの文を付けることが条件のため。
// Vite の build.license は使わない。画面の JS しか見ず、CSS・Service Worker・WebAssembly に入る分が抜けるため
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";

type Lockfile = {
  packages: Record<string, { version: string; license?: string; dev?: boolean }>;
};

// 開発用だが、自分のコードをブラウザに配るファイルに足すパッケージ
// (vite は JS を先読みする処理の preload-helper-*.js、vite-plugin-pwa は registerSW.js)
const BUILD_TOOLS = ["vite", "vite-plugin-pwa"];
// Vite の LICENSE.md の、Vite 自身の文の後に続く、Vite が中に取り込んだ物の文(110 kB)の見出し。足されるコードには入らないため、載せない
const BUNDLED_HEADING = "# Licenses of bundled dependencies";

// ライセンスの文が入っていないパッケージと、代わりに同じ文を取ってくるパッケージ
const TEXT_FROM: Record<string, string> = {
  // 同じリポジトリ(honojs/middleware)で作られている
  "@hono/zod-validator": "@hono/zod-openapi",
  // Apache-2.0 の文は、どのパッケージでも同じ(違うのは APPENDIX の著作権の行だけ)
  "drizzle-orm": "wasm-feature-detect",
};
// Apache-2.0 の文の、条件の後に付く、使い方の説明。取ってきた先の著作権の行が入るため、ここから後は載せない
const APACHE_APPENDIX = "APPENDIX: How to apply the Apache License";
// ライセンスの文が入っておらず、配る物にも入らないパッケージ。文がなくても、ビルドを止めない。
// package-lock.json の devOptional(開発用で、配るパッケージも「あれば使う」と挙げている物)は、まとめて外さない。
// 配るパッケージがそれを読み込んでいれば、配る物に入るため
const NO_TEXT_NEEDED = [
  // Svelte のコンパイラだけが使う
  "is-reference",
  "locate-character",
  // 型だけで、動くコードがない。Cloudflare の開発用の道具が入れ、drizzle-orm も、あれば使う物に挙げている
  "@cloudflare/workers-types",
];

// パッケージの中にコンパイルされて入っているのに、パッケージに文がない物と、その文(license-texts/ に、元のまま写した)
const COMPILED_IN: Record<string, string[]> = {
  // WebAssembly と、それを読み込む JS に、Emscripten の実行時のコードと、musl(C の標準ライブラリ)が入る。
  // musl の log10 だけは、残すよう求める Sun の文が、musl の COPYRIGHT になく、ソースにある。
  // ほかに入る compiler-rt・libc++・libc++abi(LLVM の例外付きの Apache-2.0)は、コンパイルした物には文を求めず、
  // dlmalloc はパブリックドメイン。
  // 写した元は、https://github.com/emscripten-core/emscripten の LICENSE と、
  // system/lib/libc/musl/ の COPYRIGHT と src/math/log10.c
  "@jsquash/webp": ["emscripten.txt", "musl.txt", "musl-log10.txt"],
};

// ライセンスの文のファイルの、パッケージのフォルダからの道のり。LICENSES フォルダ(ライセンスごとに MIT.txt 等を置く形)の中は、どの名前でも
const LICENSE_FILE = /(^|\/)((licen[cs]e|copying|notice)[^/]*|licen[cs]es\/.+)$/i;
// そのうち、パッケージ自身のライセンスの文。NOTICE や、下のフォルダにある取り込んだ物の分だけでは、足りない
const OWN_LICENSE = /^((licen[cs]e|copying)[^/]*|licen[cs]es\/.+)$/i;

// 別のパッケージの中に入った違う版は、ビルドに使わないため、直下のものだけ
const isBuildTool = (path: string) => BUILD_TOOLS.some((name) => path === `node_modules/${name}`);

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
  if (files.some((file) => OWN_LICENSE.test(file.path))) {
    return isBuildTool(path) ? texts.map((text) => before(text, BUNDLED_HEADING)) : texts;
  }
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

const compiledInTexts = (name: string): string[] =>
  (COMPILED_IN[name] ?? []).map((file) =>
    readFileSync(join(import.meta.dirname, "license-texts", file), "utf8").trim(),
  );

// root の package-lock.json にある、開発用(devDependencies)ではない全てのパッケージ(それらが使うものも)と BUILD_TOOLS の分を、fileName に出す。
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
        .filter(([path, { dev }]) => path !== "" && (!dev || isBuildTool(path)))
        .filter(([path]) => existsSync(join(root, path)))
        .map(([path, { version, license }]) => {
          const name = path.replace(/^.*node_modules\//, "");
          return [
            `## ${name} ${version} (${license ?? "license not stated"})`,
            ...sectionTexts(root, path, name),
            ...compiledInTexts(name),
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
