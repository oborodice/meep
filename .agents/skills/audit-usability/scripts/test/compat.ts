import type { Feature } from "../compat-data.ts";

type Tree = { [name: string]: Tree | string };

// 名前の木から、小さな互換の表を作る。末は、Firefox で使えるようになった版(ほかのブラウザでは、初めから使える)
export function compat(tree: Tree): Feature {
  const added = (firefox: string) => ({
    __compat: { support: { firefox: { version_added: firefox } } },
  });
  // 名前の "" は、枝そのものの版
  const build = (tree: Tree): object =>
    Object.assign(
      {},
      ...Object.entries(tree).map(([name, value]) => {
        const part = typeof value === "string" ? added(value) : build(value);
        return name === "" ? part : { [name]: part };
      }),
    );
  const parts = { css: { "at-rules": {}, properties: {}, selectors: {}, types: { color: {} } } };
  const { css = {}, api = {}, html = {}, builtins = {} } = tree as Record<string, Tree>;
  return {
    css: { ...parts.css, ...build(css) },
    api: build(api),
    html: { elements: {}, global_attributes: {}, ...build(html) },
    javascript: { builtins: build(builtins) },
  } as unknown as Feature;
}
