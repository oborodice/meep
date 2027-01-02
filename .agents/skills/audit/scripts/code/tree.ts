// コードを構文の木にして読む。TypeScript も Svelte も、同じ形(ESTree)の木になる
import { createRequire } from "node:module";
import { failureText } from "../../../working-rules/scripts/failure.ts";
import { inProject } from "../../../working-rules/scripts/project.ts";
import type { CodeFile } from "./code-files.ts";

export interface Node {
  type: string;
  start: number;
  end: number;
}

// 木の節と、それを囲む節(外側から順に)
export interface Visit {
  node: Node;
  parents: Node[];
}

const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && "type" in value && typeof value.type === "string";

const valueOf = (node: Node | undefined, key: string): unknown =>
  node && Object.entries(node).find(([name]) => name === key)?.[1];

export function child(node: Node | undefined, key: string): Node | undefined {
  const value = valueOf(node, key);
  return isNode(value) ? value : undefined;
}

export function children(node: Node | undefined, key: string): Node[] {
  const value = valueOf(node, key);
  return Array.isArray(value) ? value.filter(isNode) : [];
}

// 名前や種類など、文字で持つ値
export function text(node: Node | undefined, key: string): string | undefined {
  const value = valueOf(node, key);
  return typeof value === "string" ? value : undefined;
}

export function flag(node: Node | undefined, key: string): boolean {
  return valueOf(node, key) === true;
}

// 文字列・数・真偽の値を、書いてあるとおりに返す。ほかの式なら undefined
export function literal(node: Node | undefined): string | undefined {
  return node?.type === "Literal" ? text(node, "raw") : undefined;
}

// テンプレートの文字列(`…${x}…`)の、書いてある部分。値は、その間に入る
export const writtenParts = (template: Node): string[] =>
  children(template, "quasis").map((part) => {
    const value = valueOf(part, "value");
    const isWritten = typeof value === "object" && value !== null && "cooked" in value;
    return isWritten ? String(value.cooked) : "";
  });

// 文字列の中身。埋め込む値のないテンプレートも、文字列とみなす
export function textOf(node: Node | undefined): string | undefined {
  if (node?.type === "Literal") return text(node, "value");
  const [only, ...others] = node?.type === "TemplateLiteral" ? writtenParts(node) : [];
  return others.length === 0 ? only : undefined;
}

// 識別子の名前。既定値付きの引数なら、その名前
export function nameOf(node: Node | undefined): string | undefined {
  if (node?.type === "AssignmentPattern") return nameOf(child(node, "left"));
  return node?.type === "Identifier" ? text(node, "name") : undefined;
}

const FUNCTIONS = ["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"];

export const isFunction = (node: Node): boolean => FUNCTIONS.includes(node.type);

// 読むためのパッケージが、プロジェクトにないか、古いか、読み込めない
export class NoParser extends Error {}

const lacks = (name: string) =>
  new NoParser(`the project lacks the package ${name}, which this script needs to read its files`);

// スキルはパッケージを持たないため、動かしたプロジェクトのものを使う。読むものがあるときだけ要る
export function fromProject<T>(name: string): T {
  const load = createRequire(inProject("package.json"));
  try {
    load.resolve(name);
  } catch {
    throw lacks(name);
  }
  try {
    return load(name);
  } catch (error) {
    throw new NoParser(`the project's package ${name} can't be loaded: ${failureText(error)}`);
  }
}

export interface Tree {
  // Svelte なら、<script module>・<script>・マークアップの順。TypeScript なら、1つだけ
  roots: Node[];
  // Svelte の <script>
  instance?: Node;
  // コードのほか、マークアップと CSS のものも入る
  comments: Node[];
}

export function treeOf({ path, source }: CodeFile): Tree {
  if (path.endsWith(".svelte")) {
    const { parse } = fromProject<typeof import("svelte/compiler")>("svelte/compiler");
    const { module, instance, fragment, css, comments } = parse(source, { modern: true });
    const parts: unknown[] = [module?.content, instance?.content, fragment];
    const roots = parts.filter(isNode);
    const nodes = roots.flatMap((root) => [...visit(root)].map(({ node }) => node));
    const inMarkup = nodes.filter(({ type }) => type === "Comment");
    return {
      roots,
      instance: parts.slice(1, 2).find(isNode),
      comments: [...comments, ...inMarkup, ...(css?.comments ?? [])],
    };
  }
  const { parseSync } = fromProject<Partial<typeof import("vite")>>("vite");
  if (!parseSync) throw lacks("vite (from version 8)");
  // .js には、JSX を書くプロジェクトがある
  const options = path.endsWith(".js") ? ({ lang: "jsx" } as const) : {};
  const { program, comments, errors } = parseSync(path, source, options);
  if (errors.length > 0) throw new Error(`${path}: ${errors[0].message}`);
  return { roots: [program], comments };
}

// 木にできるファイルだけを返し、できないもの(Svelte のないプロジェクトの部品、知らない書き方)は、わけと並べてエラーの出力に出す。
// 1つもできなければ、何もない結果にせず、投げる
export function readable(files: CodeFile[]): CodeFile[] {
  const problems = new Map<CodeFile, string>();
  for (const file of files) {
    try {
      treeOf(file);
    } catch (error) {
      problems.set(file, failureText(error));
    }
  }
  const [reason] = problems.values();
  if (reason !== undefined && problems.size === files.length) throw new Error(reason);
  for (const [why, left] of Map.groupBy(problems.keys(), (file) => problems.get(file)))
    console.error(`Left out: ${left.map(({ path }) => path).join(", ")} (${why})`);
  return files.filter((file) => !problems.has(file));
}

export function* visit(node: Node, parents: Node[] = []): Generator<Visit> {
  yield { node, parents };
  const inside = [...parents, node];
  for (const value of Object.values(node)) {
    for (const next of Array.isArray(value) ? value : [value]) {
      if (isNode(next)) yield* visit(next, inside);
    }
  }
}
