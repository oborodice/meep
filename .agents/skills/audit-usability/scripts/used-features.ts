// ビルドした CSS と JavaScript が使っているもののうち、約束した一番古いブラウザに足りないものを集める
import { parseCss, type AST } from "svelte/compiler";
import ts from "typescript";
import {
  childOf,
  childrenOf,
  compatOf,
  lacking,
  type Feature,
  type Oldest,
} from "./compat-data.ts";

export type Kind = "selector" | "at-rule" | "declaration" | "script" | "markup";

export interface Lack {
  kind: Kind;
  // 使っているもの(:open、text-wrap: balance、.checkVisibility 等)
  what: string;
  browsers: string[];
  // 使っている所。script と markup では、アプリのコードでそこを探すための名前
  where: string;
}

interface Found {
  lacks: Lack[];
  // 表に載っていない CSS のプロパティ
  unknown: string[];
}

type Node = AST.CSS.Node | ReturnType<typeof parseCss>;

const MAX_PLACE = 100;
const short = (text: string): string => text.replace(/\s+/g, " ").trim().slice(0, MAX_PLACE);
const escape = (name: string): string => name.replace(/[^\w-]/g, "\\$&");
// 値の中に、ほかの言葉の一部としてではなく、あるか
const hasWord = (text: string, word: string): boolean =>
  new RegExp(`(^|[^\\w-])${escape(word)}($|[^\\w-])`).test(text);

// 知らない疑似クラスがあっても、そこだけを捨てて、決まりを残すもの
const FORGIVING = ["is", "where"];

// @font-face 等の中か(そこに書くのは、プロパティではない)
const isInside = (parents: Node[], ...names: string[]): boolean =>
  parents.some((parent) => parent.type === "Atrule" && names.includes(parent.name));

function childNodes(node: Node): Node[] {
  switch (node.type) {
    case "StyleSheetFile":
    case "Block":
    case "SelectorList":
    case "ComplexSelector":
      return node.children;
    case "Rule":
      return [node.prelude, node.block];
    case "Atrule":
      return node.block ? [node.block] : [];
    case "RelativeSelector":
      return node.selectors;
    case "PseudoClassSelector":
      return node.args ? [node.args] : [];
    default:
      return [];
  }
}

export function lacksInCss(css: string, data: Feature, oldest: Oldest): Found {
  const lacks: Lack[] = [];
  const unknown = new Set<string>();
  const functions = childrenOf(data.css.types).flatMap(([name, type]) => [
    [name, type] as const,
    ...childrenOf(type),
  ]);

  function look(node: Node, parents: Node[]): void {
    const rule = parents.findLast((parent) => parent.type === "Rule");
    const selector = rule ? short(css.slice(rule.prelude.start, rule.prelude.end)) : "";
    const report = (
      kind: Kind,
      what: string,
      feature: Feature | undefined,
      where: string,
      // @supports で確かめるときに書く言葉
      name: string,
      hasPrefixed?: (prefix: string) => boolean,
    ) => {
      const browsers = lacking(feature, oldest, hasPrefixed);
      if (browsers.length === 0) return;
      // それがあるかを、先に確かめている(@supports)
      const asked = parents.some(
        (parent) =>
          parent.type === "Atrule" &&
          parent.name === "supports" &&
          !/\bnot\b/.test(parent.prelude) &&
          hasWord(parent.prelude, name),
      );
      if (!asked) lacks.push({ kind, what, browsers, where });
    };

    if (node.type === "PseudoClassSelector" || node.type === "PseudoElementSelector") {
      const colons = node.type === "PseudoClassSelector" ? ":" : "::";
      // -webkit- の疑似要素は、どのブラウザも、知らなくても決まりを捨てない(Selectors 4)
      if (!node.name.startsWith("-webkit-"))
        report(
          parents.some((p) => p.type === "PseudoClassSelector" && FORGIVING.includes(p.name))
            ? "declaration"
            : "selector",
          `${colons}${node.name}`,
          childOf(data.css.selectors, node.name),
          selector,
          node.name,
        );
    } else if (node.type === "NestingSelector") {
      report("selector", "&", data.css.selectors.nesting, selector, "&");
    } else if (node.type === "Atrule") {
      const known = childOf(data.css["at-rules"], node.name);
      const where = short(`@${node.name} ${node.prelude}`);
      report("at-rule", `@${node.name}`, known, where, node.name);
      for (const [name, part] of known ? childrenOf(known) : [])
        if (hasWord(node.prelude, name))
          report("at-rule", `@${node.name} ${name}`, part, where, name);
    } else if (node.type === "Declaration") {
      const { property, value } = node;
      const where = short(`${selector} { ${property}: ${value} }`);
      const known = childOf(data.css.properties, property);
      // 指だけの端末には、どのみち要らないもの。頭に印の付いたものは、1つのブラウザのためにある
      if (["cursor", "resize"].includes(property) || property.startsWith("-webkit-")) return;
      const block = parents.at(-1);
      const beside =
        block?.type === "Block"
          ? block.children.flatMap((other) =>
              other.type === "Declaration" ? [other.property] : [],
            )
          : [];
      report("declaration", property, known, where, property, (prefix) =>
        beside.includes(`${prefix}${property}`),
      );
      if (!known && !property.startsWith("-") && !isInside(parents, "font-face", "property"))
        unknown.add(property);
      // プロパティごと足りなければ、値は言うまでもない
      const isWhole = known && lacking(known, oldest).length === 0;
      for (const [name, part] of isWhole ? childrenOf(known) : [])
        if (hasWord(value, name)) report("declaration", `${property}: ${name}`, part, where, name);
      for (const [name, part] of functions)
        if (new RegExp(`(^|[^\\w-])${escape(name)}\\(`).test(value))
          report("declaration", `${name}()`, part, where, name);
      // 前の色から作る色。関数ごとに載っている
      for (const [, name] of value.matchAll(/(\w+)\(\s*from\s/g))
        report(
          "declaration",
          `${name}(from …)`,
          childOf(childOf(data.css.types.color, name), "relative_syntax"),
          where,
          "from",
        );
    }
    for (const child of childNodes(node)) look(child, [...parents, node]);
  }
  look(parseCss(css), []);
  return { lacks, unknown: [...unknown] };
}

// JavaScript からは、名前しか分からず、どのオブジェクトのものかは分からない。同じ名前のものがいくつもあるときは、
// 全部に足りないときだけ挙げる(どれか1つにでも足りていれば、それを使っているとみなす)
export function lacksInScript(script: string, data: Feature, oldest: Oldest): Lack[] {
  const top = [...childrenOf(data.api), ...childrenOf(data.javascript.builtins)];
  // Intl.DateTimeFormat のように、中にもオブジェクトがあるもの
  const inner = top
    .flatMap(([, owner]) => childrenOf(owner))
    .filter(([name]) => /^[A-Z]/.test(name));
  const owners = [...top, ...inner];
  const members = new Map<string, Feature[]>();
  // どこからでも呼べるもの(fetch 等)は、self.fetch とも書く
  for (const [name, own] of top.filter(([name]) => /^[a-z]/.test(name))) members.set(name, [own]);
  for (const [, owner] of owners)
    for (const [name, member] of childrenOf(owner)) {
      const plain = name.replace(/_static$/, "");
      members.set(plain, [...(members.get(plain) ?? []), member]);
    }
  const lacks = new Map<string, Lack>();
  const report = (kind: Kind, what: string, features: Feature[], where: string) => {
    const known = features.filter((feature) => compatOf(feature));
    const missing = known.map((feature) => lacking(feature, oldest));
    if (known.length === 0 || missing.some((browsers) => browsers.length === 0)) return;
    // 一番多くのブラウザにあるもの
    const [browsers] = missing.sort((a, b) => a.length - b.length);
    lacks.set(what, { kind, what, browsers, where });
  };

  const look = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && /^[A-Z]/.test(node.text)) {
      const own = owners.filter(([name]) => name === node.text).map(([, owner]) => owner);
      report("script", node.text, own, node.text);
    }
    if (ts.isPropertyAccessExpression(node))
      report("script", `.${node.name.text}`, members.get(node.name.text) ?? [], node.name.text);
    if (ts.isCallExpression(node)) {
      const { expression, arguments: args } = node;
      const called = ts.isPropertyAccessExpression(expression) ? expression.name.text : "";
      for (const argument of args) {
        if (ts.isStringLiteralLike(argument))
          report(
            "script",
            `event ${argument.text}`,
            members.get(`${argument.text}_event`) ?? [],
            argument.text,
          );
        if (!ts.isObjectLiteralExpression(argument)) continue;
        for (const { name } of argument.properties) {
          if (!name || !ts.isIdentifier(name)) continue;
          // 引数の項目は「options_visibilityProperty_parameter」の形で載っている
          const options = (members.get(called) ?? []).flatMap((member) =>
            childrenOf(member)
              .filter(([key]) => key.split("_").includes(name.text))
              .map(([, option]) => option),
          );
          report("script", `.${called}({ ${name.text} })`, options, name.text);
        }
      }
    }
    if (
      ts.isStringLiteralLike(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddleOrTemplateTail(node)
    )
      for (const [, tag, attributes] of node.text.matchAll(/<([a-z][a-z0-9]*)((?:\s[^<>]*)?)>/g))
        for (const [, name] of attributes.matchAll(/\s([a-z][a-z-]*)/g)) {
          const attribute =
            childOf(childOf(data.html.elements, tag), name) ??
            childOf(data.html.global_attributes, name);
          if (attribute) report("markup", `<${tag} ${name}>`, [attribute], name);
        }
    ts.forEachChild(node, look);
  };
  look(ts.createSourceFile("built.js", script, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS));
  return [...lacks.values()];
}
