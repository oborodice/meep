import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

interface Entry {
  version?: string;
  resolved?: string;
  integrity?: string;
  // 置く名前と違う名前のパッケージのときだけ付く
  name?: string;
  // 親のパッケージの中に入って届くもの
  inBundle?: boolean;
  bundleDependencies?: string[];
}

const { packages }: { packages: Record<string, Entry> } = JSON.parse(
  readFileSync("package-lock.json", "utf8"),
);

const FOLDER = "node_modules/";

// 名前は、入れる場所(node_modules/a/node_modules/@b/c なら @b/c)だけから決める
function comesFromRegistry(path: string, entry: Entry): boolean {
  const name = path.slice(path.lastIndexOf(FOLDER) + FOLDER.length);
  const file = `${name.split("/").at(-1)}-${entry.version}.tgz`;
  return (
    entry.name === undefined &&
    entry.resolved === `https://registry.npmjs.org/${name}/-/${file}` &&
    entry.integrity?.startsWith("sha512-") === true
  );
}

// 取ってくる所もハッシュもないのは、中に入れて配ると書いた親と一緒に届くものだけ。中身は、親のハッシュが確かめる
function comesInParent(path: string, entry: Entry): boolean {
  // 一番上に入るものには、親がない
  const end = path.lastIndexOf(`/${FOLDER}`);
  const parent = end === -1 ? undefined : packages[path.slice(0, end)];
  return (
    entry.inBundle === true &&
    entry.resolved === undefined &&
    entry.integrity === undefined &&
    Boolean(parent?.bundleDependencies?.length)
  );
}

it("どのパッケージも、npm の registry にある同じ名前と版のものが、中身を確かめるハッシュ付きで入る", () => {
  // 場所が空のものは、このプロジェクト自身
  const entries = Object.entries(packages).filter(([path]) => path !== "");
  expect(entries.length).toBeGreaterThan(0);
  const others = entries.filter(
    ([path, entry]) => !comesFromRegistry(path, entry) && !comesInParent(path, entry),
  );
  expect(others.map(([path]) => path)).toEqual([]);
});
