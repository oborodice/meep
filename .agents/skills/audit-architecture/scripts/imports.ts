// どのファイルが、どこから何を読み込むか(import)を読む
import { posix } from "node:path";
import ts from "typescript";
import type { ReadFile } from "../../audit/scripts/code-files.ts";
import { MODULE_SCRIPT, parse } from "./source.ts";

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

function fromImport(node: ts.ImportDeclaration): Omit<Found, "specifier"> {
  const clause = node.importClause;
  const bindings = clause?.namedBindings;
  if (!clause || (bindings && ts.isNamespaceImport(bindings)))
    return { names: ALL, types: clause?.phaseModifier === ts.SyntaxKind.TypeKeyword };
  const named = bindings?.elements ?? [];
  return {
    names: [
      ...(clause.name ? ["default"] : []),
      ...named.map((element) => (element.propertyName ?? element.name).text),
    ],
    types:
      clause.phaseModifier === ts.SyntaxKind.TypeKeyword ||
      (!clause.name && named.length > 0 && named.every((element) => element.isTypeOnly)),
  };
}

function fromExport(node: ts.ExportDeclaration): Omit<Found, "specifier"> {
  const clause = node.exportClause;
  const names =
    clause && ts.isNamedExports(clause)
      ? clause.elements.map((element) => (element.propertyName ?? element.name).text)
      : ALL;
  return { names, types: node.isTypeOnly };
}

function findImports(source: ts.SourceFile): Found[] {
  const found: Found[] = [];
  const add = (specifier: ts.Node | undefined, rest: Omit<Found, "specifier">) => {
    if (specifier && ts.isStringLiteralLike(specifier))
      found.push({ specifier: specifier.text, ...rest });
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) add(node.moduleSpecifier, fromImport(node));
    else if (ts.isExportDeclaration(node)) add(node.moduleSpecifier, fromExport(node));
    else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword)
      add(node.arguments[0], { names: ALL, types: false });
    else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument))
      add(node.argument.literal, { names: ALL, types: true });
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

const packageOf = (specifier: string): string =>
  specifier.split("/", specifier.startsWith("@") ? 2 : 1).join("/");

export function readImports(files: readonly string[], readFile: ReadFile): Import[] {
  const known = new Set(files);
  // 拡張子は、省くことも(.ts、フォルダの index.ts)、書くこともある
  const resolve = (from: string, specifier: string) => {
    const base = specifier.startsWith("#shared/")
      ? specifier.slice(1)
      : posix.join(posix.dirname(from), specifier);
    return [base, `${base}.ts`, `${base}/index.ts`].find((path) => known.has(path)) ?? base;
  };
  return files.flatMap((from) =>
    findImports(parse(from, readFile(from))).map(({ specifier, ...rest }) => ({
      from,
      ...(/^[.#]/.test(specifier)
        ? { file: resolve(from, specifier) }
        : { package: packageOf(specifier) }),
      ...rest,
    })),
  );
}

// ファイルが外に出す名前。部品では <script module> のもので、<script> のもの(部品を置いた所が呼ぶ)は入らない
export function exportsOf(path: string, readFile: ReadFile): string[] {
  return parse(path, readFile(path), MODULE_SCRIPT).statements.flatMap((statement) => {
    if (ts.isExportAssignment(statement)) return ["default"];
    if (ts.isExportDeclaration(statement)) {
      const clause = statement.exportClause;
      return clause && ts.isNamedExports(clause)
        ? clause.elements.map((element) => element.name.text)
        : [];
    }
    if (!ts.canHaveModifiers(statement)) return [];
    const modifiers = ts.getModifiers(statement)?.map(({ kind }) => kind) ?? [];
    if (!modifiers.includes(ts.SyntaxKind.ExportKeyword)) return [];
    if (modifiers.includes(ts.SyntaxKind.DefaultKeyword)) return ["default"];
    if (ts.isVariableStatement(statement))
      return statement.declarationList.declarations.map(({ name }) => name.getText());
    const { name } = statement as ts.DeclarationStatement;
    return name ? [name.getText()] : [];
  });
}
