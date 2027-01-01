// スクリプトが引数を読む口。読めなければ、何が違うかを返し、main が showUsage で使い方を出して終わりの番号を返す。
// 終わらずに返すので、引数の確かめも main を通してテストできる
// 同じ役目のものが、スキルの側にもある(中身は、それぞれが使う分だけ): どちらも、相手なしで動くように
import { parseArgs, type ParseArgsOptionsConfig } from "node:util";
import { failureText } from "./failure.ts";

// 合わない引数で終わるときの番号
export const WRONG_ARGS = 2;

// readArgs が読めたもの
export type Parsed<O extends ParseArgsOptionsConfig> = ReturnType<
  typeof parseArgs<{ options: O; allowPositionals: true }>
>;

// --help か、合わない引数(reason は parseArgs の言葉。数や組み合わせが合わないときはない)
type ArgsProblem = { help: true } | { help: false; reason?: string };

// options は util.parseArgs のもの。fits は、読めた引数の数や組み合わせが合うか
export function readArgs<const O extends ParseArgsOptionsConfig>(
  options: O,
  fits: (parsed: Parsed<O>) => boolean,
  args: string[],
): Parsed<O> | ArgsProblem {
  if (args[0] === "--help") return { help: true };
  let parsed: Parsed<O>;
  try {
    parsed = parseArgs({ args, options, allowPositionals: true });
  } catch (error) {
    // 知らないフラグ、値のないフラグ。parseArgs の言葉は、- で始まる引数の渡し方も教える
    return { help: false, reason: failureText(error) };
  }
  return fits(parsed) ? parsed : { help: false };
}

// 使い方を出し、終わりの番号を返す。--help なら標準出力に出して 0、合わない引数なら理由と並べて標準エラーに出して 2
export function showUsage(usage: string, problem: ArgsProblem): number {
  if (problem.help) {
    console.log(usage);
    return 0;
  }
  console.error(problem.reason === undefined ? usage : `${problem.reason}\n${usage}`);
  return WRONG_ARGS;
}
