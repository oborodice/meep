import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { licenses } from "./licenses.ts";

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
  const emitted: { type: string; fileName: string; source: string }[] = [];
  const generateBundle = licenses("x.txt", root).generateBundle as (this: unknown) => void;
  generateBundle.call({ emitFile: (file: (typeof emitted)[number]) => emitted.push(file) });
  expect(emitted).toEqual([{ type: "asset", fileName: "x.txt", source: expect.any(String) }]);
  return emitted[0]!.source;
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

it("ライセンスの文のないパッケージも名前を出し、入っていないパッケージ(optional)は出さない", () => {
  const source = build(
    {
      "node_modules/no-text": { version: "1.0.0" },
      "node_modules/not-installed": { version: "1.0.0", license: "MIT", optional: true },
    },
    { "node_modules/no-text/index.js": "code" },
  );
  expect(source).toContain("## no-text 1.0.0 (license not stated)\n");
  expect(source).not.toContain("not-installed");
});
