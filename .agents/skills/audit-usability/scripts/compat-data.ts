// ブラウザの互換の表(MDN の @mdn/browser-compat-data)を読み、約束した一番古いブラウザに足りないものを答える
import type { Shell } from "../../working-rules/scripts/shell.ts";

const PACKAGE = "@mdn/browser-compat-data";

// 表の中での名前。スマホのものは、パソコンのものとは別に載っている
const IN_DATA = {
  Safari: ["safari", "safari_ios"],
  Chrome: ["chrome", "chrome_android"],
  Firefox: ["firefox"],
} as const;
type Browser = keyof typeof IN_DATA;
const BROWSERS = Object.keys(IN_DATA) as Browser[];

// 約束したブラウザの名前と、一番古い版
export type Oldest = Record<Browser, string>;

// 表の、1つのブラウザの1つの期間。ほかの項目は読まない
interface Statement {
  // 版の番号か "preview"。false は、まだない
  version_added: string | false;
  version_removed?: string;
  prefix?: string;
  alternative_name?: string;
  flags?: unknown[];
  partial_implementation?: boolean;
  // HTML の印も入っている
  notes?: string | string[];
}
interface Compat {
  support: Partial<Record<string, Statement | Statement[]>>;
}
// 名前でたどる木。どの段にも __compat があることがある
export interface Feature {
  [name: string]: Feature;
}

export const compatOf = (feature: Feature | undefined): Compat | undefined =>
  feature?.__compat as unknown as Compat | undefined;

// 名前を持つ子だけ。JavaScript の表には、どのオブジェクトにもある名前(constructor 等)が出てくるため、[] で直に引かない
export const childOf = (feature: Feature | undefined, name: string): Feature | undefined =>
  feature && Object.hasOwn(feature, name) ? feature[name] : undefined;

export const childrenOf = (feature: Feature): [string, Feature][] =>
  Object.entries(feature).filter(([name]) => name !== "__compat");

// 表を folder に取り寄せて読む。約20MB あり、監査でしか使わないため、package.json には入れない
export function fetchCompatData(
  shell: Shell,
  folder: string,
  version: string,
  readFile: (path: string) => string,
): Feature {
  shell.read("mkdir", ["-p", folder]);
  const options = ["--loglevel=error", "--pack-destination", folder];
  const packed = shell.read("npm", ["pack", `${PACKAGE}@${version}`, ...options]);
  shell.read("tar", ["-xzf", `${folder}/${packed}`, "-C", folder, "package/data.json"]);
  return JSON.parse(readFile(`${folder}/package/data.json`));
}

// 約束の文書(path)の中身から読む(「- Safari 18 or later」の形の行)
export function oldestBrowsers(text: string, path: string): Oldest {
  const versions = BROWSERS.map((browser) => {
    const version = new RegExp(`^- ${browser} ([\\d.]+) or later`, "m").exec(text)?.[1];
    if (version === undefined)
      throw new Error(`${path} has no line such as "- ${browser} 18 or later"`);
    return [browser, version] as const;
  });
  return Object.fromEntries(versions) as Oldest;
}

// 版を [上の番号, 下の番号] にする。「≤37」は 37 とみなす。preview は数にならず、どの版にも届かない
function numbers(version: string): [number, number] {
  const [major, minor = 0] = version.replace("≤", "").split(".").map(Number);
  return [major, minor];
}

function reached(version: string | false | undefined, at: string): boolean {
  if (!version) return false;
  const [[major, minor], [atMajor, atMinor]] = [numbers(version), numbers(at)];
  return major < atMajor || (major === atMajor && minor <= atMinor);
}

const inUse = (statement: Statement, at: string): boolean =>
  reached(statement.version_added, at) && !reached(statement.version_removed, at);

// 名前のとおりに動く。設定で入れるもの・別の名前のものは数えない
const isNamed = (statement: Statement): boolean =>
  !statement.flags && !statement.prefix && !statement.alternative_name;
const isWhole = (statement: Statement): boolean =>
  isNamed(statement) && !statement.partial_implementation;

// 表の注記を、印を除いてかっこに入れたもの。なければ空
function noteOf({ notes = [] }: Statement): string {
  const text = [notes]
    .flat()
    .join(" ")
    .replace(/<[^>]*>/g, "");
  return text && ` (${text})`;
}

// 足りないブラウザを、使えるようになった版と並べる(「Safari 18.2」「Firefox never」。一部だけ動くなら、「Safari partly」に表の注記を添える)。どれでも使えるなら空。
// hasPrefixed は、頭に -webkit- 等を付けた書き方も、並べて書いてあるか
export function lacking(
  feature: Feature | undefined,
  oldest: Oldest,
  hasPrefixed: (prefix: string) => boolean = () => false,
): string[] {
  const support = compatOf(feature)?.support;
  if (!support) return [];
  return BROWSERS.flatMap((browser) => {
    const missing = IN_DATA[browser].flatMap((name) => {
      // 表にないブラウザは、分からないので数えない
      const statements = [support[name] ?? []].flat();
      const works = statements.some(
        (statement) =>
          inUse(statement, oldest[browser]) &&
          (isWhole(statement) || (statement.prefix && hasPrefixed(statement.prefix))),
      );
      if (statements.length === 0 || works) return [];
      const partial = statements.find(
        (statement) => inUse(statement, oldest[browser]) && isNamed(statement),
      );
      if (partial) return [{ name, since: `partly${noteOf(partial)}` }];
      const added = statements.find(isWhole)?.version_added;
      return [{ name, since: added || "never" }];
    });
    if (missing.length === 0) return [];
    const onlyOnPhones = missing.every(({ name }) => name !== IN_DATA[browser][0]);
    return [`${browser}${onlyOnPhones ? " on phones" : ""} ${missing[0].since}`];
  });
}
