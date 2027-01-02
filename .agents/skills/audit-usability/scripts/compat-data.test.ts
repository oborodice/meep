import { describe, expect, it } from "vitest";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import {
  fetchCompatData,
  lacking,
  oldestBrowsers,
  type Feature,
  type Oldest,
} from "./compat-data.ts";

const OLDEST: Oldest = { Safari: "18", Chrome: "128", Firefox: "125" };
const EVERYWHERE = { safari: "1", safari_ios: "1", chrome: "1", chrome_android: "1", firefox: "1" };

// 使えるようになった版(か、期間の並び)から、表の1つを作る
function feature(changes: Record<string, unknown>): Feature {
  const support = Object.entries({ ...EVERYWHERE, ...changes })
    .filter(([, added]) => added !== undefined)
    .map(([browser, added]) => [
      browser,
      typeof added === "object" ? added : { version_added: added },
    ]);
  return { __compat: { support: Object.fromEntries(support) } } as unknown as Feature;
}

describe("lacking", () => {
  it.each([
    ["どれでも使える", {}, []],
    ["約束した版そのもので入った", { chrome: "128", chrome_android: "128" }, []],
    ["次の版で入った", { chrome: "129", chrome_android: "129" }, ["Chrome 129"]],
    ["小さい番号だけが新しい", { safari: "18.2", safari_ios: "18.2" }, ["Safari 18.2"]],
    ["「≤」の付いた版", { chrome: "≤37" }, []],
    ["まだない", { firefox: false }, ["Firefox never"]],
    ["出る前の版にだけある", { firefox: "preview" }, ["Firefox preview"]],
    ["スマホだけにない", { safari_ios: false }, ["Safari on phones never"]],
    ["表にないブラウザ", { chrome_android: undefined }, []],
  ])("%s", (_, changes, expected) => {
    expect(lacking(feature(changes), OLDEST)).toEqual(expected);
  });

  it.each([
    ["設定で入れるもの", { version_added: "100", flags: [{}] }],
    ["別の名前のもの", { version_added: "100", alternative_name: "x" }],
    ["なくなったもの", { version_added: "100", version_removed: "120" }],
  ])("%sは、使えないとみなす", (_, statement) => {
    expect(lacking(feature({ firefox: [statement] }), OLDEST)).toEqual([
      expect.stringMatching(/^Firefox (never|100)$/),
    ]);
  });

  it("一部だけ動くものは、そうと分かるように返す", () => {
    const statement = { version_added: "100", partial_implementation: true };
    expect(lacking(feature({ firefox: statement }), OLDEST)).toEqual(["Firefox partly"]);
  });

  it.each([
    ["1つ", 'Not <code>x</code>, see <a href="https://a">bug 1</a>.', "Not x, see bug 1."],
    ["2つ", ["One.", "Two."], "One. Two."],
  ])("一部だけ動くものには、表の注記(%s)を、印を除いて添える", (_, notes, expected) => {
    const statement = { version_added: "100", partial_implementation: true, notes };
    expect(lacking(feature({ firefox: statement }), OLDEST)).toEqual([
      `Firefox partly (${expected})`,
    ]);
  });

  it("後の版でなくなったものは、約束した版では使える", () => {
    const statement = { version_added: "100", version_removed: "126" };
    expect(lacking(feature({ firefox: statement }), OLDEST)).toEqual([]);
  });

  it("頭に印の付いた書き方は、並べて書いてあるときだけ、使えるとみなす", () => {
    const prefixed = [{ version_added: "130" }, { version_added: "3", prefix: "-moz-" }];
    const target = feature({ firefox: prefixed });
    expect(lacking(target, OLDEST, (prefix) => prefix === "-moz-")).toEqual([]);
    expect(lacking(target, OLDEST)).toEqual(["Firefox 130"]);
  });

  it("表にないものは、足りないとは言わない", () => {
    expect(lacking(undefined, OLDEST)).toEqual([]);
    expect(lacking({}, OLDEST)).toEqual([]);
  });
});

describe("oldestBrowsers", () => {
  const INSTALL =
    "- Safari 18.2 or later\n- Chrome 128 or later, or another\n- Firefox 125 or later";

  it("約束した版を、文書から読む", () => {
    expect(oldestBrowsers(INSTALL, "a.md")).toEqual({
      Safari: "18.2",
      Chrome: "128",
      Firefox: "125",
    });
  });

  it("書いていないブラウザがあれば、名前を付けて投げる", () => {
    expect(() => oldestBrowsers(INSTALL.replace("Firefox", "Opera"), "a.md")).toThrow(
      'a.md has no line such as "- Firefox 18 or later"',
    );
  });
});

it("決めた版の表だけを、渡したフォルダに取り寄せて読む", () => {
  const shell = fakeShell([], { "npm pack": "mdn-1.2.3.tgz" });
  const files: Record<string, string> = { "/tmp/x/package/data.json": '{"css":{}}' };
  expect(fetchCompatData(shell, "/tmp/x", "1.2.3", (path) => files[path] ?? "")).toEqual({
    css: {},
  });
  expect(shell.ran).toEqual([
    "mkdir -p /tmp/x",
    "npm pack @mdn/browser-compat-data@1.2.3 --loglevel=error --pack-destination /tmp/x",
    "tar -xzf /tmp/x/mdn-1.2.3.tgz -C /tmp/x package/data.json",
  ]);
});
