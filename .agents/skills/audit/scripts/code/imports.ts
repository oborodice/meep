// どのファイルが、どこから何を読み込むか(import)を読む
import type { ReadFile } from "./code-files.ts";
import { importedPathIn } from "./import-paths.ts";
import { child, children, nameOf, text, textOf, treeOf, visit, type Node } from "./tree.ts";

export interface Import {
  from: string;
  // リポジトリのファイルの道のり。パッケージなら undefined
  file?: string;
  // パッケージの名前(@a/b、node:fs)。リポジトリのファイルなら undefined
  package?: string;
  // 読み込む名前。"*" は全部(import * as、動的な import、副作用だけの import)
  names: string[];
  // 型だけの import か
  types: boolean;
}

type Found = Pick<Import, "names" | "types"> & { specifier: string };

const ALL = ["*"];

// { a as b } の a。default と * as x は、その印
function namesOf(node: Node): string[] {
  const names = children(node, "specifiers").flatMap((specifier) => {
    if (specifier.type === "ImportDefaultSpecifier") return ["default"];
    if (specifier.type === "ImportNamespaceSpecifier") return ALL;
    return nameOf(child(specifier, "imported") ?? child(specifier, "local")) ?? [];
  });
  return names.length > 0 ? names : ALL;
}

function isTypeOnly(node: Node): boolean {
  if ([text(node, "importKind"), text(node, "exportKind")].includes("type")) return true;
  const specifiers = children(node, "specifiers");
  return specifiers.length > 0 && specifiers.every((s) => text(s, "importKind") === "type");
}

// 読み込む節でないか、行き先を書いていなければ、何も返さない
function importsIn(node: Node): Found[] {
  const found = (source: Node | undefined, names: string[], types: boolean): Found[] => {
    const specifier = textOf(source);
    return specifier === undefined ? [] : [{ specifier, names, types }];
  };
  switch (node.type) {
    case "ImportDeclaration":
    case "ExportNamedDeclaration":
    case "ExportAllDeclaration":
      return found(child(node, "source"), namesOf(node), isTypeOnly(node));
    case "ImportExpression":
      return found(child(node, "source"), ALL, false);
    // require("…")。どの名前を使うかは追わない
    case "CallExpression":
      return nameOf(child(node, "callee")) === "require"
        ? found(children(node, "arguments")[0], ALL, false)
        : [];
    // typeof import("…") 等。行き先の名前が、.ts の木では source、.svelte の木では argument
    case "TSImportType":
      return found(child(node, "source") ?? child(node, "argument"), ALL, true);
    default:
      return [];
  }
}

const packageOf = (specifier: string): string =>
  specifier.split("/", specifier.startsWith("@") ? 2 : 1).join("/");

export function readImports(files: readonly string[], readFile: ReadFile): Import[] {
  const importedPath = importedPathIn(new Set(files), readFile);
  return files.flatMap((from) =>
    treeOf({ path: from, source: readFile(from) })
      .roots.flatMap((root) => [...visit(root)])
      .flatMap(({ node }) => importsIn(node))
      .map(({ specifier, ...rest }) => {
        const file = importedPath(from, specifier);
        return { from, ...(file ? { file } : { package: packageOf(specifier) }), ...rest };
      }),
  );
}

// ファイルが外に出す名前。部品では <script module> のもので、<script> のもの(部品を置いた所が呼ぶ)は入らない
export function exportsOf(path: string, readFile: ReadFile): string[] {
  const { roots, instance } = treeOf({ path, source: readFile(path) });
  return roots
    .filter((root) => root !== instance)
    .flatMap((root) => children(root, "body"))
    .flatMap((statement) => {
      if (statement.type === "ExportDefaultDeclaration") return ["default"];
      const declaration = child(statement, "declaration");
      const named = [declaration, ...children(declaration, "declarations")].map((declared) =>
        child(declared, "id"),
      );
      const listed = children(statement, "specifiers").map((s) => child(s, "exported"));
      return [...named, ...listed].flatMap((name) => nameOf(name) ?? []);
    });
}
