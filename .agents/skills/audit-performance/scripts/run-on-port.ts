// アプリを動かして測るスクリプトの、共通の入口。引数を読み、空のデータから用意して、測ったものを出す
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { failureText, printFailure } from "../../working-rules/scripts/failure.ts";
import { needPlaywright } from "../../audit/scripts/app/app.ts";
import { type App, FORM } from "./app-file.ts";
import { fixSlowdown } from "./page/phone-speed.ts";

interface Options {
  usage: string;
  args: string[];
  // プロジェクトのファイルを読む
  read: () => Promise<App>;
  // ブラウザを使うスクリプトで true にする
  usesBrowser?: boolean;
  // 画面の CPU を遅くするスクリプトで true にし、倍率(--slowdown)も受け取る
  slows?: boolean;
  // ポートの次に、actions のどれか1つの名前を渡してもらう
  picksActions?: boolean;
}

// measure は、port でサーバを動かして測り、出す文を返す
export async function runOnPort(
  { usage, args, read, usesBrowser = false, slows = false, picksActions = false }: Options,
  measure: (app: App, port: number, group: string) => Promise<string>,
): Promise<number> {
  // 組の名前は、ファイルが決める。ファイルがなければ、そのわけを、引数が合ってから(か、使い方と一緒に)言う
  const app = await read().catch((error) => new Error(failureText(error)));
  const isGroup = (name: string) => app instanceof Error || Object.hasOwn(app.actions, name);
  const isCount = (text: string) => /^[1-9]\d*$/.test(text);
  const parsed = readArgs(
    { slowdown: { type: "string" } },
    ({ positionals: [port = "", ...rest], values: { slowdown } }) =>
      isCount(port) &&
      (slowdown === undefined || (slows && isCount(slowdown))) &&
      (picksActions ? rest.length === 1 && isGroup(rest[0]!) : rest.length === 0),
    args,
  );
  if ("help" in parsed) {
    if (app instanceof Error) return showUsage(`${usage}\n\n${app.message}`, parsed);
    const groups = picksActions ? `\nThe groups: ${Object.keys(app.actions).join(", ")}` : "";
    return showUsage(usage + groups + (parsed.help ? `\n\n${FORM}` : ""), parsed);
  }
  const [port, group = ""] = parsed.positionals;
  const { slowdown } = parsed.values;
  try {
    if (app instanceof Error) throw app;
    if (slowdown !== undefined) fixSlowdown(Number(slowdown));
    if (usesBrowser) needPlaywright();
    await app.prepare(Number(port));
    console.log(await measure(app, Number(port), group));
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}
