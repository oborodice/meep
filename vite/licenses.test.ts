import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { licenses } from "./licenses.ts";

// root のプロジェクトの分として出したファイルの中身を返す
function emit(root: string): string {
  const emitted: { type: string; fileName: string; source: string }[] = [];
  const generateBundle = licenses("x.txt", root).generateBundle as (this: unknown) => void;
  generateBundle.call({ emitFile: (file: (typeof emitted)[number]) => emitted.push(file) });
  expect(emitted).toEqual([{ type: "asset", fileName: "x.txt", source: expect.any(String) }]);
  return emitted[0]!.source;
}

// 試しのプロジェクトを一時フォルダに作り、出したファイルの中身を返す。
// packages は package-lock.json に書くパッケージ、files はパッケージの中のファイル(道のりと中身)
function build(packages: Record<string, object>, files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "licenses-"));
  onTestFinished(() => rmSync(root, { recursive: true }));
  const lockfile = { packages: { "": { version: "0.1.0", license: "MIT" }, ...packages } };
  writeFileSync(join(root, "package-lock.json"), JSON.stringify(lockfile));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return emit(root);
}

it("開発用ではない全てのパッケージの、名前・版・ライセンスの文を出す。別のパッケージの中に入ったものは、分けて出す", () => {
  const source = build(
    {
      "node_modules/@scope/a": { version: "1.0.0", license: "MIT" },
      "node_modules/@scope/a/node_modules/b": { version: "2.0.0", license: "ISC" },
      "node_modules/tool": { version: "3.0.0", license: "MIT", dev: true },
    },
    {
      "node_modules/@scope/a/LICENSE": "text of a\n",
      "node_modules/@scope/a/index.js": "code of a",
      "node_modules/@scope/a/node_modules/b/license": "text of b\n",
      "node_modules/tool/LICENSE": "text of tool\n",
    },
  );
  expect(source).toBe(
    "# Licenses of the packages this app uses\n\n" +
      "## @scope/a 1.0.0 (MIT)\n\ntext of a\n\n" +
      "## b 2.0.0 (ISC)\n\ntext of b\n",
  );
});

it("下のフォルダにあるライセンスの文や、綴りの違う名前・NOTICE・COPYING も出す", () => {
  const source = build(
    { "node_modules/a": { version: "1.0.0", license: "MIT" } },
    {
      "node_modules/a/LICENCE.md": "text of a",
      "node_modules/a/NOTICE": "notice of a",
      "node_modules/a/codec/LICENSE.codec.md": "text of the codec",
      "node_modules/a/other/COPYING": "text of the other",
    },
  );
  for (const text of ["text of a", "notice of a", "text of the codec", "text of the other"]) {
    expect(source).toContain(text);
  }
});

it("LICENSES フォルダ(ライセンスごとに MIT.txt 等を置く形)の中は、どの名前のファイルも出す。名前が似ているだけのフォルダの中は出さない", () => {
  const source = build(
    { "node_modules/a": { version: "1.0.0", license: "MIT AND ISC" } },
    {
      "node_modules/a/LICENSES/MIT.txt": "text of MIT",
      "node_modules/a/LICENSES/ISC.txt": "text of ISC",
      "node_modules/a/notice/index.js": "code of a",
    },
  );
  expect(source).toContain("text of MIT");
  expect(source).toContain("text of ISC");
  expect(source).not.toContain("code of a");
});

it("ライセンスの種類が書かれていないパッケージは、見出しにそう出す", () => {
  const source = build(
    { "node_modules/a": { version: "1.0.0" } },
    { "node_modules/a/LICENSE": "text of a" },
  );
  expect(source).toContain("## a 1.0.0 (license not stated)\n");
});

it("入っていないパッケージ(optional)は出さない", () => {
  const source = build(
    { "node_modules/not-installed": { version: "1.0.0", license: "MIT", optional: true } },
    {},
  );
  expect(source).not.toContain("not-installed");
});

it.each([
  ["ない", {}],
  ["空の", { "node_modules/no-text/LICENSE": "\n" }],
  ["なく、NOTICE だけがある", { "node_modules/no-text/NOTICE": "notice" }],
  [
    "なく、取り込んだ物の分だけがある",
    { "node_modules/no-text/codec/LICENSE": "text of the codec" },
  ],
])("ライセンスの文が%sパッケージがあれば、名前を出してビルドを止める", (_, files) => {
  const packages = {
    "node_modules/no-text": { version: "1.0.0", license: "MIT" },
    "node_modules/other": { version: "1.0.0", license: "MIT" },
  };
  const others = {
    "node_modules/no-text/index.js": "code",
    "node_modules/other/LICENSE": "text of the other",
  };
  expect(() => build(packages, { ...others, ...files })).toThrow("No license text for no-text");
});

it("配るパッケージの文は、中に取り込んだ物の分まで、全部載せる", () => {
  const text = "text of a\n\n# Licenses of bundled dependencies\n\ntext of the bundled";
  const source = build(
    { "node_modules/a": { version: "1.0.0", license: "MIT" } },
    { "node_modules/a/LICENSE.md": text },
  );
  expect(source).toContain(text);
});

it("文を取ってくる先のパッケージが入っていなければ、文のないパッケージの名前を出してビルドを止める", () => {
  const packages = { "node_modules/drizzle-orm": { version: "1.0.0", license: "Apache-2.0" } };
  expect(() => build(packages, { "node_modules/drizzle-orm/index.js": "code" })).toThrow(
    "No license text for drizzle-orm",
  );
});

it("文を取ってくる先のパッケージに NOTICE しかなければ、文のないパッケージの名前を出してビルドを止める", () => {
  const packages = { "node_modules/drizzle-orm": { version: "1.0.0", license: "Apache-2.0" } };
  const files = {
    "node_modules/drizzle-orm/index.js": "code",
    "node_modules/wasm-feature-detect/NOTICE": "notice of the other",
  };
  expect(() => build(packages, files)).toThrow("No license text for drizzle-orm");
});

it("コードを足すビルドの道具でも、別の開発用のパッケージの中に入ったものは出さない", () => {
  const source = build(
    { "node_modules/tool/node_modules/vite": { version: "1.0.0", license: "MIT", dev: true } },
    { "node_modules/tool/node_modules/vite/LICENSE.md": "text of the inner vite" },
  );
  expect(source).not.toContain("vite");
});

it("ライセンスの文が COPYING だけのパッケージも、その文を載せる", () => {
  const source = build(
    { "node_modules/a": { version: "1.0.0", license: "MIT" } },
    { "node_modules/a/COPYING": "text of a" },
  );
  expect(source).toContain("## a 1.0.0 (MIT)\n\ntext of a\n");
});

it("配る物に入らず、ライセンスの文のないパッケージでも、入っている NOTICE は載せる", () => {
  const source = build(
    { "node_modules/is-reference": { version: "1.0.0", license: "MIT" } },
    { "node_modules/is-reference/NOTICE": "notice of is-reference" },
  );
  expect(source).toContain("## is-reference 1.0.0 (MIT)\n\nnotice of is-reference\n");
});

it("別のパッケージから文を取ってきても、パッケージに入っている NOTICE は載せる", () => {
  const source = build(
    {
      "node_modules/drizzle-orm": { version: "1.0.0", license: "Apache-2.0" },
      "node_modules/wasm-feature-detect": { version: "1.0.0", license: "Apache-2.0" },
    },
    {
      "node_modules/drizzle-orm/NOTICE": "notice of drizzle",
      "node_modules/wasm-feature-detect/LICENSE": "text of Apache",
    },
  );
  expect(source).toContain("text of Apache\n\nnotice of drizzle\n\n## wasm-feature-detect");
});

describe("このアプリのパッケージ", () => {
  // 名前の見出しから、次の見出しまで
  function section(name: string): string | undefined {
    const sections = emit(join(import.meta.dirname, "..")).split(/^## /m);
    return sections.find((text) => text.startsWith(`${name} `));
  }

  it("文の入っていないパッケージには、同じ文の別のパッケージから取った文を、取った先と一緒に載せる", () => {
    const hono = section("@hono/zod-validator");
    expect(hono).toContain("this one is from @hono/zod-openapi.");
    expect(hono).toMatch(/Copyright .* Hono contributors\n[^]*Permission is hereby granted/);
    const drizzle = section("drizzle-orm");
    expect(drizzle).toContain("this one is from wasm-feature-detect.");
    expect(drizzle).toMatch(/Apache License\n +Version 2.0[^]*END OF TERMS AND CONDITIONS/);
  });

  it("文が入っておらず、配る物にも入らないパッケージは、見出しだけを載せる", () => {
    expect(section("is-reference")).toMatch(/^is-reference \S+ \(MIT\)\n\n$/);
  });

  it("別のパッケージから取った文に、取った先の著作権の行を入れない", () => {
    expect(section("wasm-feature-detect")).toContain("Google Inc.");
    expect(section("drizzle-orm")).not.toContain("Google Inc.");
  });

  it("WebP を作る WebAssembly に入った、libwebp・Emscripten・musl と、musl の log10 の文も載せる", () => {
    // 順に並ぶため、次の見出しの文で区切る。区切らないと、欠けた文の代わりに、次の文に合ってしまう
    const [libwebp, emscripten, musl, log10] = section("@jsquash/webp")!.split(
      /^(?=Emscripten is available|musl as a whole|Copyright \(C\) 1993 by Sun)/m,
    );
    expect(libwebp).toMatch(/Copyright .* Google Inc\.[^]*Redistribution and use[^]*AS IS/);
    const mit = "[^]*Permission is hereby granted[^]*THE SOFTWARE IS PROVIDED";
    expect(emscripten).toMatch(new RegExp(`Copyright .* Emscripten authors${mit}`));
    expect(musl).toMatch(new RegExp(`Copyright .* Rich Felker${mit}`));
    expect(log10).toMatch(/Sun Microsystems[^]*provided that this notice\s+is preserved/);
  });

  it("ビルドが足すコードの、Vite と vite-plugin-pwa の文も載せる。Vite が中に取り込んだ物の文は載せない", () => {
    const vite = section("vite");
    expect(vite).toMatch(/Copyright .* Vite contributors\n[^]*Permission is hereby granted/);
    expect(vite).not.toContain("bundled dependencies");
    expect(section("vite-plugin-pwa")).toMatch(/Copyright [^]*Permission is hereby granted/);
  });
});
