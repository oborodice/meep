// .svelte を含むファイルの構文を読む
import ts from "typescript";

const SCRIPT = /^<script\b.*>$/;
export const MODULE_SCRIPT = /^<script\b.*\bmodule\b.*>$/;

// .svelte は、opening に合う <script> の中だけを残す。行の番号が変わらないよう、ほかの行は空にする
function scriptOnly(svelte: string, opening: RegExp): string {
  let inside = false;
  return svelte
    .split("\n")
    .map((line) => {
      if (opening.test(line)) inside = true;
      else if (line === "</script>") inside = false;
      else if (inside) return line;
      return "";
    })
    .join("\n");
}

export function parse(path: string, text: string, opening = SCRIPT): ts.SourceFile {
  const code = path.endsWith(".svelte") ? scriptOnly(text, opening) : text;
  return ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

export const lineOf = (node: ts.Node): number =>
  node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1;
