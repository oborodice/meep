// アプリを使うときの操作に、どれだけかかるかを、中身が少ないときと多いときで比べて出す
import { type App, readApp, type ReadApp, type Tools } from "../app-file.ts";
import { runOnPort } from "../run-on-port.ts";
import { median, spread, table } from "../table.ts";
import { scrollTo, withApp, type Opened } from "./open-app.ts";
import { costOf, untilQuiet, type Cost } from "./page-cost.ts";

const USAGE = `usage: node <skills>/audit-performance/scripts/page/use.ts <port> <group> [--slowdown <times>]
Builds the app, then prints what each action of a group costs the page, with the CPU as slow as a phone's,
with little and with large data: the median (shortest-longest) of the runs, in ms.
--slowdown slows the CPU that many times instead of measuring how many a phone needs.
It deletes this checkout's local data first. Takes two to five minutes.`;

const RUNS = 3;

export type Used = Map<string, Cost[]>;

// 操作を measure で測る道具
const toolsWith = (measure: Tools["measure"]): Tools => ({
  measure,
  repeat: async (name, act, before = async () => {}) => {
    await before();
    await act(0);
    for (let n = 1; n <= RUNS; n++) {
      await before();
      await measure(name, () => act(n));
    }
  },
  untilQuiet,
  scrollTo,
});

async function costsOf(app: App, { newTab, signInFilled }: Opened, group: string): Promise<Used> {
  const tab = await newTab();
  await signInFilled(tab);
  const costs: Used = new Map();
  const tools = toolsWith(async (name, act) => {
    const all = costs.get(name) ?? [];
    all.push(await costOf(tab, act));
    costs.set(name, all);
  });
  await app.actions[group]!(tab, tools);
  return costs;
}

// 比べる2つの、中身の数
type Counts = Pick<App, "few" | "many">;

export function report(counts: Counts, few: Used, many: Used): string {
  const rows = [...few].flatMap(([name, less]) => {
    const row = (label: string, entries: number, costs: Cost[]) => [
      label,
      String(entries),
      ...(["wait", "longest", "busy"] as const).map((key) =>
        spread(costs.map((cost) => cost[key])),
      ),
      ...(["layouts", "elements"] as const).map((key) =>
        String(median(costs.map((cost) => cost[key]))),
      ),
    ];
    return [row(name, counts.few, less), row("", counts.many, many.get(name)!)];
  });
  return table([
    ["action", "entries", "wait", "longest stop", "busy", "layouts", "elements added"],
    ...rows,
  ]);
}

const measureAll = async (
  app: App,
  port: number,
  group: string,
): Promise<[few: Used, many: Used]> => [
  await withApp(app, port, app.few, (opened) => costsOf(app, opened, group)),
  await withApp(app, port, app.many, (opened) => costsOf(app, opened, group)),
];

export const main = (
  args: string[],
  read: ReadApp = readApp,
  measure = measureAll,
): Promise<number> =>
  runOnPort(
    {
      usage: USAGE,
      args,
      read: () => read("few", "many", "prepare", "fill", "start", "openFilled", "actions"),
      usesBrowser: true,
      slows: true,
      picksActions: true,
    },
    async (app, port, group) => report(app, ...(await measure(app, port, group))),
  );

// ブラウザやサーバが動いたままでも終わるように、番号を渡して終える
if (import.meta.main) process.exit(await main(process.argv.slice(2)));
