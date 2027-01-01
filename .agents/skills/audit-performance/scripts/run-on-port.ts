// アプリを動かして測るスクリプトの、共通の入口。引数を読み、空のデータから用意して、測ったものを出す
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import type { Shell } from "../../working-rules/scripts/shell.ts";
import { checkPort } from "../../../project/audit/scripts/app.ts";
import { prepareEmpty } from "../../../project/audit/scripts/prepare.ts";
import { fixSlowdown } from "./page/phone-speed.ts";

// measure は、port でサーバを動かして測り、出す文を返す。groups があれば、ポートの次に、そのどれか1つを渡してもらう。
// slows は、画面の CPU を遅くするスクリプトで true にし、倍率(--slowdown)も受け取る
export async function runOnPort<G extends string = never>(
  {
    usage,
    args,
    shell,
    slows = false,
  }: { usage: string; args: string[]; shell: Shell; slows?: boolean },
  measure: (port: number, group: G) => Promise<string>,
  groups?: readonly G[],
): Promise<number> {
  const isCount = (text: string) => /^[1-9]\d*$/.test(text);
  const parsed = readArgs(
    { slowdown: { type: "string" } },
    ({ positionals: [port = "", ...rest], values: { slowdown } }) =>
      isCount(port) &&
      (slowdown === undefined || (slows && isCount(slowdown))) &&
      (groups ? rest.length === 1 && groups.some((group) => group === rest[0]) : rest.length === 0),
    args,
  );
  if ("help" in parsed) return showUsage(usage, parsed);
  const [port, group] = parsed.positionals;
  const { slowdown } = parsed.values;
  try {
    if (slowdown !== undefined) fixSlowdown(Number(slowdown));
    await checkPort(Number(port));
    prepareEmpty(shell);
    console.log(await measure(Number(port), group as G));
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}
