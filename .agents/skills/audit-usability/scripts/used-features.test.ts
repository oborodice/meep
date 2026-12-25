import { describe, expect, it } from "vitest";
import type { Oldest } from "./compat-data.ts";
import { compat } from "./test/compat.ts";
import { lacksInCss, lacksInScript } from "./used-features.ts";

const OLDEST: Oldest = { Safari: "17", Chrome: "120", Firefox: "125" };
const [OLD, NEW] = ["1", "130"];

describe("lacksInCss", () => {
  const data = compat({
    css: {
      selectors: { open: NEW, hover: OLD, picker: NEW, nesting: NEW, "-webkit-thumb": NEW },
      "at-rules": { layer: OLD, "starting-style": NEW, media: { "": OLD, "inverted-colors": NEW } },
      properties: {
        color: OLD,
        width: { "": OLD, stretch: NEW },
        "text-box": { "": NEW, "trim-both": NEW },
        cursor: NEW,
        "-webkit-hyphens": NEW,
      },
      types: { "calc-size": NEW, color: { oklch: { "": OLD, relative_syntax: NEW } } },
    },
  });
  // 何に足りないかと、使っている所だけを見る
  const lacks = (css: string) =>
    lacksInCss(css, data, OLDEST).lacks.map(({ kind, what, where }) => [kind, what, where]);

  it("知らないと決まりごと捨てるセレクタを、その決まりと並べる。足りるものは出さない", () => {
    expect(lacksInCss("a:hover, b:open { color: red }", data, OLDEST).lacks).toEqual([
      { kind: "selector", what: ":open", browsers: ["Firefox 130"], where: "a:hover, b:open" },
    ]);
    expect(lacks("a::picker(select) {}")).toEqual([["selector", "::picker", "a::picker(select)"]]);
    expect(lacks("a { &:hover {} }")).toEqual([["selector", "&", "&:hover"]]);
  });

  it("長いセレクタは、初めの100文字にする", () => {
    const selector = `${"a ".repeat(60)}b:open`;
    expect(lacks(`${selector} {}`)).toEqual([["selector", ":open", selector.slice(0, 100)]]);
  });

  it("-webkit- の疑似要素は、知らないブラウザも決まりを捨てないので、出さない", () => {
    expect(lacks("a::-webkit-thumb {}")).toEqual([]);
  });

  it(":is と :where の中のものは、決まりが残るので分ける。:not の中のものは、決まりごと捨てる", () => {
    expect(lacks("a:is(:open) {}")).toEqual([["declaration", ":open", "a:is(:open)"]]);
    expect(lacks("a:not(:open) {}")).toEqual([["selector", ":open", "a:not(:open)"]]);
  });

  it("@ の決まりと、その条件を見る", () => {
    expect(lacks("@layer x { @starting-style { a { color: red } } }")).toEqual([
      ["at-rule", "@starting-style", "@starting-style"],
    ]);
    expect(lacks("@media (inverted-colors) {}")).toEqual([
      ["at-rule", "@media inverted-colors", "@media (inverted-colors)"],
    ]);
  });

  it("プロパティ・値・関数・前の色から作る色を見る", () => {
    expect(lacks("a { text-box: trim }")).toEqual([
      ["declaration", "text-box", "a { text-box: trim }"],
    ]);
    expect(lacks("a { width: stretch }")).toEqual([
      ["declaration", "width: stretch", "a { width: stretch }"],
    ]);
    expect(lacks("a { --x: calc-size(auto, size) }")).toEqual([
      ["declaration", "calc-size()", "a { --x: calc-size(auto, size) }"],
    ]);
    expect(lacks("a { color: oklch(from red l c h) }")).toEqual([
      ["declaration", "oklch(from …)", "a { color: oklch(from red l c h) }"],
    ]);
    expect(lacks("a { text-box: trim-both }")).toHaveLength(1);
    expect(lacks("a { --x: calc-size }")).toEqual([]);
    expect(lacks("a { width: var(--stretch-by); color: oklch(0 0 0) }")).toEqual([]);
  });

  it("あるかを先に確かめた所は出さない。ほかのものを確かめた所・ないときの所は出す", () => {
    expect(lacks("@supports (text-box: trim) { a { text-box: trim } }")).toEqual([]);
    expect(lacks("@supports (color: red) { a { text-box: trim } }")).toHaveLength(1);
    expect(lacks("@supports not (text-box: trim) { a { text-box: trim } }")).toHaveLength(1);
    expect(lacks("@supports (width: stretch) { a { width: stretch } }")).toEqual([]);
  });

  it("頭に印を付けた書き方が同じ決まりに並んでいれば、出さない", () => {
    const prefixed = compat({ css: { properties: {} } });
    prefixed.css.properties = {
      "user-select": {
        __compat: {
          support: { firefox: [{ version_added: "3", prefix: "-moz-" }, { version_added: "130" }] },
        },
      },
    } as unknown as typeof prefixed;
    const count = (css: string) => lacksInCss(css, prefixed, OLDEST).lacks.length;
    expect(count("a { -moz-user-select: none; user-select: none }")).toBe(0);
    expect(count("a { user-select: none }")).toBe(1);
  });

  it("指だけの端末には要らないもの(cursor 等)と、1つのブラウザのためのものは、出さない", () => {
    expect(lacks("a { cursor: pointer; -webkit-hyphens: auto }")).toEqual([]);
  });

  it("表に載っていないプロパティを、1度ずつ返す。変数・印の付いたもの・@property と @font-face の中は除く", () => {
    const css = `a { color: red; new-one: 1; --x: 1; -webkit-old: 1 } b { new-one: 2 }
      @property --y { syntax: "*"; inherits: false }
      @font-face { src: url(a) }`;
    expect(lacksInCss(css, data, OLDEST).unknown).toEqual(["new-one"]);
  });
});

describe("lacksInScript", () => {
  const data = compat({
    api: {
      OldThing: { "": OLD, open: OLD, shared: OLD },
      NewThing: { "": NEW, shared: NEW, begin: NEW, make_static: NEW, late_event: NEW },
      late: OLD,
      soon: NEW,
      Thing: { "": OLD, late: NEW, format: NEW },
      Element: { check: { "": OLD, options_deep_parameter: NEW, options_plain_parameter: OLD } },
    },
    builtins: {
      Map: { "": OLD, groupBy_static: NEW },
      Intl: { "": OLD, OldFormat: { "": OLD, format: OLD }, NewFormat: NEW },
    },
    html: {
      elements: { button: { "": OLD, command: NEW, type: OLD } },
      global_attributes: { popover: NEW },
    },
  });
  const lacks = (script: string) => lacksInScript(script, data, OLDEST).map(({ what }) => what);

  it("足りないものの名前と、それを探す言葉を返す", () => {
    expect(lacksInScript("a.begin()", data, OLDEST)).toEqual([
      { kind: "script", what: ".begin", browsers: ["Firefox 130"], where: "begin" },
    ]);
  });

  it("オブジェクトの名前と、そこから直に呼ぶものを見る", () => {
    expect(lacks("new NewThing(); new OldThing(); NewThing.make; Map.groupBy(a, b)")).toEqual([
      "NewThing",
      ".make",
      ".groupBy",
    ]);
  });

  it("同じ名前のもののどれかが使えるなら、出さない", () => {
    expect(lacks("a.shared; a.open()")).toEqual([]);
  });

  it("同じ名前のもののどれにも足りないなら、一番多くのブラウザにあるものを挙げる", () => {
    const two = compat({ api: { A: { go: NEW }, B: { go: NEW } } });
    const missing = { version_added: NEW };
    two.api.A.go = {
      __compat: { support: { chrome: missing, firefox: missing } },
    } as unknown as typeof two;
    expect(lacksInScript("a.go()", two, OLDEST)[0].browsers).toEqual(["Firefox 130"]);
  });

  it("オブジェクトの中のオブジェクトと、どこからでも呼べるものも、同じ名前のものに数える", () => {
    expect(lacks("a.format(); self.late")).toEqual([]);
    expect(lacks("new Intl.NewFormat()")).toEqual([".NewFormat", "NewFormat"]);
  });

  it("どこからでも呼べるものも、名前だけなら、変数と見分けられないので出さない", () => {
    expect(lacks("soon()")).toEqual([]);
    expect(lacks("self.soon()")).toEqual([".soon"]);
  });

  it("どのオブジェクトにもある名前を、表のものと取り違えない", () => {
    expect(lacks("a.constructor; a.toString(); a.unknown")).toEqual([]);
  });

  it("引数に渡した項目と、知らせの名前を見る", () => {
    expect(lacks("a.check({ deep: true, plain: true })")).toEqual([".check({ deep })"]);
    expect(lacks('a.addEventListener("late", b)')).toEqual(["event late"]);
  });

  it("文字列とテンプレートの中のマークアップの、属性を見る", () => {
    expect(lacks('x(\'<button type="button" command="a">b</button>\')')).toEqual([
      "<button command>",
    ]);
    for (const template of [
      "`<div popover>${1}`",
      "`${1}<div popover>${2}`",
      "`${1}<div popover>`",
    ])
      expect(lacks(`x(${template})`)).toEqual(["<div popover>"]);
  });
});
