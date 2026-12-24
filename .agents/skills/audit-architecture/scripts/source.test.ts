import { expect, it } from "vitest";
import { MODULE_SCRIPT, parse } from "./source.ts";

it.each(["<script module>", '<script module lang="ts">', '<script lang="ts" module>'])(
  "%s と <script> の両方を読み、opening を渡せば、それに合うものだけを読む",
  (moduleTag) => {
    const svelte = `${moduleTag}\nconst a = 1;\n</script>\n<script>\nconst b = 2;\n</script>\n`;
    const texts = (opening?: RegExp) =>
      parse("src/A.svelte", svelte, opening).statements.map((statement) => statement.getText());
    expect(texts()).toEqual(["const a = 1;", "const b = 2;"]);
    expect(texts(MODULE_SCRIPT)).toEqual(["const a = 1;"]);
  },
);

it(".svelte は、<script> の中だけを、行の番号を変えずに読む", () => {
  const svelte = '<!-- x -->\n<script lang="ts">\n  const a = 1;\n</script>\n\n<p>{b}</p>\n';
  const source = parse("src/A.svelte", svelte);
  expect(source.statements.map((statement) => statement.getText())).toEqual(["const a = 1;"]);
  const { line } = source.getLineAndCharacterOfPosition(source.statements[0].getStart());
  expect(line).toBe(2);
});
