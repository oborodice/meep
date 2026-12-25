// コードの中の関数を、大きさ・重なり・引数と一緒に出す
import { lineAt, type CodeFile } from "./code-files.ts";
import { tokensOf } from "./tokens.ts";
import { child, children, isFunction, nameOf, text, treeOf, visit, type Node } from "./tree.ts";

const BRANCHES = new Set([
  "IfStatement",
  "ForStatement",
  "ForInStatement",
  "ForOfStatement",
  "WhileStatement",
  "DoWhileStatement",
  "SwitchStatement",
  "TryStatement",
]);

export interface MeasuredFunction {
  place: string;
  name: string;
  // コメントと空の行を除いた行の数。中の関数の行も入る
  lines: number;
  // 分かれ道・繰り返しの重なり
  depth: number;
  params: Node[];
}

// 関数を置いた所から、呼び名を付ける
function functionName(node: Node, parent: Node | undefined): string {
  const holder = parent?.type === "CallExpression" ? child(parent, "callee") : undefined;
  if (holder)
    return `(given to ${nameOf(holder) ?? text(child(holder, "property"), "name") ?? "a call"})`;
  return (
    nameOf(child(node, "id")) ??
    nameOf(child(parent, "id")) ??
    text(child(parent, "key"), "name") ??
    "(no name)"
  );
}

// 分かれ道・繰り返しが、いくつ重なっているか。else if は深くせず、中の関数は、その関数で数える
function depthOf(body: Node): number {
  let deepest = 0;
  for (const { node, parents } of visit(body)) {
    if (!BRANCHES.has(node.type) || parents.some(isFunction)) continue;
    const around = [...parents, node].filter(
      (inner, i, all) => BRANCHES.has(inner.type) && child(all[i - 1], "alternate") !== inner,
    );
    deepest = Math.max(deepest, around.length);
  }
  return deepest;
}

export function functionsIn(file: CodeFile): MeasuredFunction[] {
  const starts = tokensOf(file.source).map(({ start }) => ({
    start,
    line: lineAt(file.source, start),
  }));
  const linesIn = ({ start, end }: Node) =>
    new Set(starts.filter((token) => token.start >= start && token.start < end).map((t) => t.line))
      .size;
  return treeOf(file)
    .roots.flatMap((root) => [...visit(root)])
    .flatMap(({ node, parents }) => {
      const body = child(node, "body");
      if (!isFunction(node) || !body) return [];
      return {
        place: `${file.path}:${lineAt(file.source, node.start)}`,
        name: functionName(node, parents.at(-1)),
        lines: linesIn(node),
        depth: depthOf(body),
        params: children(node, "params"),
      };
    });
}
