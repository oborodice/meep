// アプリを使うときの操作に、どれだけかかるかを、メモが少ないときと多いときで比べて出す
import type { Page } from "playwright";
import { realShell, type Shell } from "../../../working-rules/scripts/shell.ts";
import * as app from "../../../../project/audit/scripts/app.ts";
import { FEW, MANY, memoId } from "../large-data.ts";
import { scrollTo, withApp, type Opened } from "./open-app.ts";
import { costOf, untilQuiet, type Cost } from "./page-cost.ts";
import { runOnPort } from "../run-on-port.ts";
import { median, spread, table } from "../table.ts";

const USAGE = `usage: node <skills>/audit-performance/scripts/page/use.ts <port> edit|screens [--slowdown <times>]
Builds the app, then prints what each action of a group costs the page (edit: typing, adding, trashing,
bringing back and receiving; screens: switching, scrolling and turning the phone), with the CPU as slow as a
phone's, with ${FEW} and with ${MANY} memos: the median (shortest-longest) of up to three runs, in ms.
Opening a screen the first time, measured once, and again are separate lines.
--slowdown slows the CPU that many times instead of measuring how many a phone needs.
It deletes this checkout's local data (.cloudflare/state) first. Takes two to five minutes.`;

const RUNS = 3;
// 「カードが多い」とみなす枚数(.agents/project/criteria/performance.md)。少ない方のメモ(FEW)も、この数だけある
const MANY_CARDS = 200;
// 向きを変えたスマホの画面
const TALL = { width: 390, height: 844 };
const WIDE = { width: 844, height: 390 };
// large-data.ts の、短い・長いメモの場所
const SHORT_MEMO = 0;
const LONG_MEMO = 3;

export type Used = Map<string, Cost[]>;

type Measure = (name: string, act: () => Promise<unknown>) => Promise<void>;
type Actions = (tab: Page, measure: Measure) => Promise<void>;

// act を続けて行う。n は何回目か(0から)。初めの1回は、コードを読み込んで整える時間が入るため、測らない。
// before は、act の前に毎回する、測らないこと
async function repeat(
  measure: Measure,
  name: string,
  act: (n: number) => Promise<unknown>,
  before: () => Promise<unknown> = async () => {},
) {
  await before();
  await act(0);
  for (let n = 1; n <= RUNS; n++) {
    await before();
    await measure(name, () => act(n));
  }
}

const edit: Actions = async (tab, measure) => {
  const type = () => tab.keyboard.press("a");
  await app.composerField(tab).focus();
  await repeat(measure, "type in the composer", type);
  await app.composerField(tab).fill("");
  await app.cards(tab).nth(SHORT_MEMO).focus();
  await repeat(measure, "type in a short memo", type);
  await app.cards(tab).nth(LONG_MEMO).focus();
  await repeat(measure, "type in a long memo", type);
  await repeat(measure, "add a memo", (n) => app.write(tab, `書いた${n}`));
  const trash = app.trashButton(tab.locator(app.CARD).first());
  await repeat(measure, "trash a memo", () => trash.click());
  // 元に戻せるのは、最後に入れた1つだけのため、戻すたびに、その前に入れる
  await repeat(
    measure,
    "undo the trashing",
    () => app.undoButton(tab).click(),
    () => trash.click(),
  );
  await repeat(measure, "receive a change", async (n) => {
    const body = `ほかの端末で直した${n}`;
    await app.sendMemos(tab, [{ id: memoId(LONG_MEMO + 1), body }]);
    await app.sync(tab);
    await app.untilShown(tab, body);
  });
  await app.goTo(tab, "ゴミ箱");
  const restore = app.restoreButton(tab.locator(app.CARD).first());
  await repeat(measure, "restore from the trash", () => restore.click());
};

const screens: Actions = async (tab, measure) => {
  // 初めて開くときは、カードを作る所から始まり、2回目とは仕事が違うため、分けて出す
  for (const time of ["first time", ...Array<string>(RUNS).fill("again")]) {
    await measure(`open the trash, ${time}`, () => app.goTo(tab, "ゴミ箱"));
    await measure(`open a category, ${time}`, () => app.goTo(tab, "カテゴリ0"));
    await measure(`back to all the memos, ${time}`, () => app.goTo(tab, "全てのメモ"));
  }
  // どの回も、まだ出していないカードを作るため、初めの1回も測る
  for (let n = 0; n < RUNS; n++)
    await measure("scroll to the next cards", () => scrollTo(tab, "bottom"));
  // カードをたくさん出した画面にする(測らない)
  while ((await app.cards(tab).count()) < MANY_CARDS) {
    await scrollTo(tab, "bottom");
    await untilQuiet(tab);
  }
  await scrollTo(tab, "top");
  await app.cards(tab).nth(SHORT_MEMO).focus();
  await repeat(measure, `type, with ${MANY_CARDS} cards shown`, () => tab.keyboard.press("a"));
  for (const viewport of [TALL, WIDE]) {
    await measure(`turn the phone, with ${MANY_CARDS} shown`, () => tab.setViewportSize(viewport));
  }
};

const GROUPS = { edit, screens };
type Group = keyof typeof GROUPS;

async function costsOf({ newTab, signInFilled }: Opened, actions: Actions): Promise<Used> {
  const tab = await newTab();
  await signInFilled(tab);
  const costs: Used = new Map();
  await actions(tab, async (name, act) => {
    const all = costs.get(name) ?? [];
    all.push(await costOf(tab, act));
    costs.set(name, all);
  });
  return costs;
}

export function report(few: Used, many: Used): string {
  const rows = [...few].flatMap(([name, less]) => {
    const row = (label: string, memos: number, costs: Cost[]) => [
      label,
      String(memos),
      ...(["wait", "longest", "busy"] as const).map((key) =>
        spread(costs.map((cost) => cost[key])),
      ),
      ...(["layouts", "elements"] as const).map((key) =>
        String(median(costs.map((cost) => cost[key]))),
      ),
    ];
    return [row(name, FEW, less), row("", MANY, many.get(name)!)];
  });
  return table([
    ["action", "memos", "wait", "longest stop", "busy", "layouts", "elements added"],
    ...rows,
  ]);
}

const measureAll = async (port: number, group: Group): Promise<[few: Used, many: Used]> => [
  await withApp(port, FEW, (opened) => costsOf(opened, GROUPS[group])),
  await withApp(port, MANY, (opened) => costsOf(opened, GROUPS[group])),
];

export const main = (
  args: string[],
  shell: Shell,
  measure: typeof measureAll = measureAll,
): Promise<number> =>
  runOnPort(
    { usage: USAGE, args, shell, slows: true },
    async (port, group) => report(...(await measure(port, group))),
    Object.keys(GROUPS) as Group[],
  );

// ブラウザやサーバが動いたままでも終わるように、番号を渡して終える
if (import.meta.main) process.exit(await main(process.argv.slice(2), realShell));
