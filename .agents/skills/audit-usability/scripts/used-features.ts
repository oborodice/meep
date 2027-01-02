// ビルドした CSS と JavaScript が使っているもののうち、約束した一番古いブラウザに足りないものを集める
import type { AST, parseCss as ParseCss } from "svelte/compiler";
import type Typescript from "typescript";
import { fromProject } from "../../working-rules/scripts/project.ts";
import {
  childOf,
  childrenOf,
  compatOf,
  lacking,
  type Feature,
  type Oldest,
} from "./compat-data.ts";

// JavaScript を読むもの。読むとき(lacksInScript)に、プロジェクトのものを入れる
let ts: typeof Typescript;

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

type Node = AST.CSS.Node | ReturnType<typeof ParseCss>;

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

// 1か所で使っているもの。足りるかどうかは、まだ見ていない
interface CssUse {
  kind: Kind;
  what: string;
  feature: Feature | undefined;
  // @supports で確かめるときに書く言葉
  name: string;
  // lacking に渡すもの
  hasPrefixed?: (prefix: string) => boolean;
}

function usedPseudo(
  node: AST.CSS.PseudoClassSelector | AST.CSS.PseudoElementSelector,
  parents: Node[],
  data: Feature,
): CssUse[] {
  const { type, name } = node;
  // -webkit- の疑似要素は、どのブラウザも、知らなくても決まりを捨てない(Selectors 4)
  if (name.startsWith("-webkit-")) return [];
  const isForgiven = parents.some(
    (parent) => parent.type === "PseudoClassSelector" && FORGIVING.includes(parent.name),
  );
  return [
    {
      kind: isForgiven ? "declaration" : "selector",
      what: `${type === "PseudoClassSelector" ? ":" : "::"}${name}`,
      feature: childOf(data.css.selectors, name),
      name,
    },
  ];
}

function usedInAtRule({ name, prelude }: AST.CSS.Atrule, data: Feature): CssUse[] {
  const feature = childOf(data.css["at-rules"], name);
  const parts = feature ? childrenOf(feature) : [];
  return [
    { kind: "at-rule", what: `@${name}`, feature, name },
    ...parts
      .filter(([part]) => hasWord(prelude, part))
      .map(([part, feature]): CssUse => {
        return { kind: "at-rule", what: `@${name} ${part}`, feature, name: part };
      }),
  ];
}

// 指だけの端末には、どのみち要らないもの。頭に印の付いたものは、1つのブラウザのためにある
const isIgnored = (property: string): boolean =>
  ["cursor", "resize"].includes(property) || property.startsWith("-webkit-");

function usedProperty(
  { property }: AST.CSS.Declaration,
  block: Node | undefined,
  data: Feature,
): CssUse {
  const beside = block?.type === "Block" ? block.children : [];
  return {
    kind: "declaration",
    what: property,
    feature: childOf(data.css.properties, property),
    name: property,
    hasPrefixed: (prefix) =>
      beside.some(
        (other) => other.type === "Declaration" && other.property === `${prefix}${property}`,
      ),
  };
}

function usedKeywords({ property, value }: AST.CSS.Declaration, data: Feature): CssUse[] {
  const known = childOf(data.css.properties, property);
  return (known ? childrenOf(known) : [])
    .filter(([name]) => hasWord(value, name))
    .map(([name, feature]) => ({
      kind: "declaration",
      what: `${property}: ${name}`,
      feature,
      name,
    }));
}

function usedFunctions({ value }: AST.CSS.Declaration, data: Feature): CssUse[] {
  const functions = childrenOf(data.css.types).flatMap(([name, type]) => [
    [name, type] as const,
    ...childrenOf(type),
  ]);
  // 前の色から作る色。関数ごとに載っている
  const relativeColors = [...value.matchAll(/(\w+)\(\s*from\s/g)];
  return [
    ...functions
      .filter(([name]) => new RegExp(`(^|[^\\w-])${escape(name)}\\(`).test(value))
      .map(([name, feature]): CssUse => {
        return { kind: "declaration", what: `${name}()`, feature, name };
      }),
    ...relativeColors.map(([, name]): CssUse => {
      const feature = childOf(childOf(data.css.types.color, name), "relative_syntax");
      return { kind: "declaration", what: `${name}(from …)`, feature, name: "from" };
    }),
  ];
}

function usedInDeclaration(
  node: AST.CSS.Declaration,
  block: Node | undefined,
  data: Feature,
  oldest: Oldest,
): CssUse[] {
  if (isIgnored(node.property)) return [];
  const property = usedProperty(node, block, data);
  // プロパティごと足りなければ、値は言うまでもない
  const isWhole = lacking(property.feature, oldest).length === 0;
  return [property, ...(isWhole ? usedKeywords(node, data) : []), ...usedFunctions(node, data)];
}

function usedIn(node: Node, parents: Node[], data: Feature, oldest: Oldest): CssUse[] {
  switch (node.type) {
    case "PseudoClassSelector":
    case "PseudoElementSelector":
      return usedPseudo(node, parents, data);
    case "NestingSelector":
      return [{ kind: "selector", what: "&", feature: data.css.selectors.nesting, name: "&" }];
    case "Atrule":
      return usedInAtRule(node, data);
    case "Declaration":
      return usedInDeclaration(node, parents.at(-1), data, oldest);
    default:
      return [];
  }
}

// それがあるかを、先に確かめているか(@supports)
const isAsked = (name: string, parents: Node[]): boolean =>
  parents.some(
    (parent) =>
      parent.type === "Atrule" &&
      parent.name === "supports" &&
      !/\bnot\b/.test(parent.prelude) &&
      hasWord(parent.prelude, name),
  );

const isUnknown = ({ property }: AST.CSS.Declaration, parents: Node[], data: Feature): boolean =>
  !childOf(data.css.properties, property) &&
  !isIgnored(property) &&
  !property.startsWith("-") &&
  !isInside(parents, "font-face", "property");

function placeOf(css: string, node: Node, parents: Node[]): string {
  if (node.type === "Atrule") return short(`@${node.name} ${node.prelude}`);
  const rule = parents.findLast((parent) => parent.type === "Rule");
  const selector = rule ? short(css.slice(rule.prelude.start, rule.prelude.end)) : "";
  return node.type === "Declaration"
    ? short(`${selector} { ${node.property}: ${node.value} }`)
    : selector;
}

export function lacksInCss(css: string, data: Feature, oldest: Oldest): Found {
  const lacks: Lack[] = [];
  const unknown = new Set<string>();

  function look(node: Node, parents: Node[]): void {
    for (const { kind, what, feature, name, hasPrefixed } of usedIn(node, parents, data, oldest)) {
      const browsers = lacking(feature, oldest, hasPrefixed);
      if (browsers.length > 0 && !isAsked(name, parents))
        lacks.push({ kind, what, browsers, where: placeOf(css, node, parents) });
    }
    if (node.type === "Declaration" && isUnknown(node, parents, data)) unknown.add(node.property);
    for (const child of childNodes(node)) look(child, [...parents, node]);
  }
  const { parseCss } = fromProject<{ parseCss: typeof ParseCss }>("svelte/compiler");
  look(parseCss(css), []);
  return { lacks, unknown: [...unknown] };
}

// JavaScript から名前で呼ぶもの
interface Names {
  // オブジェクト(Intl 等)。同じ名前のものが、いくつもあることがある
  objects: [string, Feature][];
  // オブジェクトの中の物と、どこからでも呼べるもの(fetch 等。self.fetch とも書く)
  members: Map<string, Feature[]>;
}

function namesIn(data: Feature): Names {
  const top = [...childrenOf(data.api), ...childrenOf(data.javascript.builtins)];
  // Intl.DateTimeFormat のように、中にもオブジェクトがあるもの
  const inner = top
    .flatMap(([, owner]) => childrenOf(owner))
    .filter(([name]) => /^[A-Z]/.test(name));
  const objects = [...top, ...inner];
  const members = new Map<string, Feature[]>();
  for (const [name, own] of top.filter(([name]) => /^[a-z]/.test(name))) members.set(name, [own]);
  for (const [, owner] of objects)
    for (const [name, member] of childrenOf(owner)) {
      const plain = name.replace(/_static$/, "");
      members.set(plain, [...(members.get(plain) ?? []), member]);
    }
  return { objects, members };
}

// 1か所で使っている名前と、その名前で載っているもの
interface ScriptUse {
  kind: Kind;
  what: string;
  features: Feature[];
  // アプリのコードで、そこを探すための名前
  name: string;
}

function usedInCall(node: Typescript.CallExpression, { members }: Names): ScriptUse[] {
  const { expression, arguments: args } = node;
  const called = ts.isPropertyAccessExpression(expression) ? expression.name.text : "";
  return args.flatMap((argument): ScriptUse[] => {
    if (ts.isStringLiteralLike(argument)) {
      const { text } = argument;
      const features = members.get(`${text}_event`) ?? [];
      return [{ kind: "script", what: `event ${text}`, features, name: text }];
    }
    if (!ts.isObjectLiteralExpression(argument)) return [];
    return argument.properties.flatMap(({ name }) => {
      if (!name || !ts.isIdentifier(name)) return [];
      // 引数の項目は「options_visibilityProperty_parameter」の形で載っている
      const features = (members.get(called) ?? []).flatMap((member) =>
        childrenOf(member)
          .filter(([key]) => key.split("_").includes(name.text))
          .map(([, option]) => option),
      );
      return [{ kind: "script", what: `.${called}({ ${name.text} })`, features, name: name.text }];
    });
  });
}

// 文字列に書いた HTML の属性
function usedInMarkup(text: string, data: Feature): ScriptUse[] {
  return [...text.matchAll(/<([a-z][a-z0-9]*)((?:\s[^<>]*)?)>/g)].flatMap(([, tag, attributes]) =>
    [...attributes.matchAll(/\s([a-z][a-z-]*)/g)].map(([, name]): ScriptUse => {
      const attribute =
        childOf(childOf(data.html.elements, tag), name) ??
        childOf(data.html.global_attributes, name);
      return {
        kind: "markup",
        what: `<${tag} ${name}>`,
        features: attribute ? [attribute] : [],
        name,
      };
    }),
  );
}

function namesUsedIn(node: Typescript.Node, names: Names, data: Feature): ScriptUse[] {
  if (ts.isIdentifier(node) && /^[A-Z]/.test(node.text)) {
    const features = names.objects
      .filter(([name]) => name === node.text)
      .map(([, object]) => object);
    return [{ kind: "script", what: node.text, features, name: node.text }];
  }
  if (ts.isPropertyAccessExpression(node)) {
    const { text } = node.name;
    const features = names.members.get(text) ?? [];
    return [{ kind: "script", what: `.${text}`, features, name: text }];
  }
  if (ts.isCallExpression(node)) return usedInCall(node, names);
  if (
    ts.isStringLiteralLike(node) ||
    ts.isTemplateHead(node) ||
    ts.isTemplateMiddleOrTemplateTail(node)
  )
    return usedInMarkup(node.text, data);
  return [];
}

// 同じ名前のものの、全部に足りないブラウザ。どれか1つにでも足りていれば、それを使っているとみなして、空
function lackingInAll(features: Feature[], oldest: Oldest): string[] {
  const missing = features
    .filter((feature) => compatOf(feature))
    .map((feature) => lacking(feature, oldest));
  // 一番多くのブラウザにあるもの
  return missing.sort((a, b) => a.length - b.length)[0] ?? [];
}

// JavaScript からは、名前しか分からず、どのオブジェクトのものかは分からない
export function lacksInScript(script: string, data: Feature, oldest: Oldest): Lack[] {
  ts = fromProject("typescript");
  const names = namesIn(data);
  const lacks = new Map<string, Lack>();

  const look = (node: Typescript.Node): void => {
    for (const { kind, what, features, name } of namesUsedIn(node, names, data)) {
      const browsers = lackingInAll(features, oldest);
      if (browsers.length > 0) lacks.set(what, { kind, what, browsers, where: name });
    }
    ts.forEachChild(node, look);
  };
  look(ts.createSourceFile("built.js", script, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS));
  return [...lacks.values()];
}
