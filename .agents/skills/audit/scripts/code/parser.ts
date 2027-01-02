// JavaScript と TypeScript を、acorn と、その TypeScript 用の拡張で木にする。どちらも、動かしたプロジェクトのものを使う
import type { Parser as AcornParser } from "acorn";
import { failureText } from "../../../working-rules/scripts/failure.ts";
import {
  fromProject,
  NoPackage,
  versionInProject,
} from "../../../working-rules/scripts/project.ts";
import type { Node } from "./tree.ts";

// 使うパッケージと、使える一番古い版。約780のファイルと、いろいろな書き方を、版ごとに読ませて決めた(2027-01-02):
// - acorn は、8.16.0 から、CommonJS として読める(sourceType の commonjs)。8.15.0 までは、知らない値を黙って受け取る
// - 拡張は、1.0.9 まで、require で読み込んだ acorn と組むと、TypeScript のほとんどを読めず、1.0.10 は、コメントを2度返すことがある
const OLDEST = { acorn: "8.16.0", "@sveltejs/acorn-typescript": "1.0.11" };

type Parser = typeof AcornParser;

// 読めるが、動かすと誤りになるもの(2度決めた名前等)では止めない。それを見つけるのは、型の確かめの仕事
const lenient = (Base: Parser): Parser =>
  class extends Base {
    raiseRecoverable() {}
  };

const isOlder = (version: string, than: string): boolean =>
  version.localeCompare(than, "en", { numeric: true }) < 0;

// 使えないわけ。使えるなら undefined
function problemWith(name: string, oldest: string): string | undefined {
  const version = versionInProject(name);
  if (version === undefined) return `${name} is missing`;
  return isOlder(version, oldest) ? `${name} ${version} is older than ${oldest}` : undefined;
}

const unusable = (problems: string) =>
  new NoPackage(
    `the project lacks what reads its JavaScript and TypeScript (${problems}). This adds it: npm install -D ${Object.keys(OLDEST).join(" ")}`,
  );

function loadParsers() {
  const problems = Object.entries(OLDEST).flatMap(
    ([name, oldest]) => problemWith(name, oldest) ?? [],
  );
  if (problems.length > 0) throw unusable(problems.join(", "));
  try {
    // 拡張は、自分で読み込む acorn ではなく、渡した Parser の持つ acorn を使う。プロジェクトに2つの版があっても、混ざらない
    const { Parser: Base } = fromProject<typeof import("acorn")>("acorn");
    const { tsPlugin } = fromProject<typeof import("@sveltejs/acorn-typescript")>(
      "@sveltejs/acorn-typescript",
    );
    return {
      js: Base.extend(lenient),
      ts: Base.extend(tsPlugin({ jsx: false }), lenient),
      tsx: Base.extend(tsPlugin({ jsx: true }), lenient),
    };
  } catch (error) {
    throw unusable(failureText(error));
  }
}

let parsers: ReturnType<typeof loadParsers> | undefined;

// コードを読むスクリプトは、始める前にこれを呼ぶ。パッケージが使えなければ、わけと、入れるコマンドを持つ NoPackage を投げる。
// 読めるものだけを出したり、何もない一覧を出したりすると、調べて何もなかったように見えるため
export const needParser = () => (parsers ??= loadParsers());

// .js には、JSX を書くプロジェクトがある。JSX も読む形は、JSX のない a < b > (c) を型の付いた呼び出しと読むため、後で試す
function parsersFor(path: string): Parser[] {
  const { js, ts, tsx } = needParser();
  if (/\.[cm]?ts$/.test(path)) return [ts];
  return path.endsWith(".tsx") ? [tsx] : [js, tsx];
}

interface Parsed {
  program: Node;
  comments: Node[];
}

function parseAs(parser: Parser, sourceType: "module" | "commonjs", source: string): Parsed {
  const comments: Node[] = [];
  const program = parser.parse(source, {
    ecmaVersion: "latest",
    sourceType,
    // 拡張が、いつも求める
    locations: true,
    // かっこも節にする。ないと、(function () {…})() の関数が、呼び出しに渡した関数に見える
    preserveParens: true,
    onComment: (_isBlock, _text, start, end) => {
      // 初めの行の #! は、コメントではなく、動かし方を決めるコード
      if (!source.startsWith("#!", start)) comments.push({ type: "Comment", start, end });
    },
  });
  return { program, comments };
}

// どの読み方でも木にできなければ、初めの読み方の誤りを投げる
export function parseCode(path: string, source: string): Parsed {
  const errors: unknown[] = [];
  for (const parser of parsersFor(path)) {
    for (const sourceType of ["module", "commonjs"] as const) {
      try {
        return parseAs(parser, sourceType, source);
      } catch (error) {
        errors.push(error);
      }
    }
  }
  throw errors[0];
}
