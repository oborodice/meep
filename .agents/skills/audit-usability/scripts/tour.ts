// アプリを、決まった状態ごとに、4つの幅で開き、並べた絵を残し、測ったことをまとめて出す。
// どんな状態があり、どう行くかは、プロジェクトのファイル(FILE)が言う。見つけた物がよいかどうかは決めない。使い方は ../SKILL.md
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import type { BrowserContext, BrowserContextOptions, Page } from "playwright";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { failureText, printFailure } from "../../working-rules/scripts/failure.ts";
import * as app from "../../audit/scripts/app/app.ts";
import { FORM_END, readProjectFile } from "../../audit/scripts/app/project-file.ts";
import { Findings } from "./findings.ts";
import { coveredText, cutText, nearlyAligned, smallTargets } from "./look.ts";

const FILE = ".agents/project/audit-usability/tour.ts";

interface State {
  // 撮った絵のファイルの名前にする
  name: string;
  // 中身がまだない時に見る(どれも、中身を入れる前に巡る)
  empty?: boolean;
  // アプリを開く前にすること(通信を失敗させる等)
  before?: (device: BrowserContext) => Promise<unknown>;
  // その状態に行き、着いたと分かるものが出るまで待つ。出なければ投げ、着けなかったと伝わる
  show: (tab: Page, device: BrowserContext) => Promise<unknown>;
}

// プロジェクトのファイルが外に出すもの。S は、そこで項目を足した状態
export interface Tour<S extends State = State> {
  prepare: (port: number) => unknown;
  start: (port: number, minutes: number) => Promise<{ url: string; stop: () => Promise<unknown> }>;
  device?: BrowserContextOptions;
  enter: (tab: Page, state: S) => Promise<unknown>;
  fill: (tab: Page) => Promise<unknown>;
  states: S[];
}

const FORM = `${FILE} tells this script how to use the project's app. It exports, with Page and
BrowserContext as in Playwright:
  prepare(port)          stops when the port is taken, deletes the local data and builds the app
  start(port, minutes)   serves what was built: { url, stop() }. The server ends with the script, also when
                         that fails or is stopped, and after that time at the latest
  device                 if needed, options of every browser context, such as { locale: "de-DE" }
  enter(page, state)     on the page just opened, signs in and waits for what the state starts from
  fill(page)             on the page just opened, signs in and adds entries, once for all states
  states                 a list of { name, show(page, context), empty, before(context) }:
    show     goes to the state, and waits for what shows that it is there; it runs once on a phone and
             once with a mouse, in the order of the list and on the same data
    empty    true where the state is seen before fill
    before   if needed, what to do before the page opens, such as making requests fail
${FORM_END}`;

const readTour = () =>
  readProjectFile<Tour>(FILE, FORM, ["prepare", "start", "enter", "fill", "states"]);

const usage = (
  states: string,
) => `usage: node <skills>/audit-usability/scripts/tour.ts <port> <folder> [<state>…]
Deletes the local data and builds the app, then opens each state on a phone (320 and 390px wide)
and with a mouse (768 and 1440px), and prints what it measured. Saves two pictures of each state:
<folder>/<state>-phone.png, both widths in both themes, and -wide.png, both in the light theme.
With 40 states, it takes about five minutes; stop a server on that data before. Without a state, it goes
through all: ${states}`;

// 巡り終わる前に、サーバが止まらないように。全部で約5分かかったため(2026-12-25)、その3倍
const MINUTES = 15;

interface Screen {
  // 絵のファイルの名前に付ける
  name: "phone" | "wide";
  touch: boolean;
  themes: ("light" | "dark")[];
  sizes: { width: number; height: number }[];
}
// 小さいスマホ(WCAG 1.4.10 と同じ幅)と、よくあるスマホ。並びの替わる境(768px)と、広い窓。
// テーマで替わるのは色だけで、スマホの絵で分かるため、広い方は1つのテーマだけにし、見る絵を減らす
const SCREENS: Screen[] = [
  {
    name: "phone",
    touch: true,
    themes: ["light", "dark"],
    sizes: [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
    ],
  },
  {
    name: "wide",
    touch: false,
    themes: ["light"],
    sizes: [
      { width: 768, height: 900 },
      { width: 1440, height: 900 },
    ],
  },
];

const MEASURES = {
  "Targets under 44px on a touch screen": smallTargets,
  "Text under something else": coveredText,
  "Text cut off, or wider than its place": cutText,
  "Neighbors up to 4px out of line": nearlyAligned,
};

// 状態に入る前の、開いたばかりのタブ
async function open(
  { browser, url, project }: Shared,
  screen: Screen,
  before?: State["before"],
): Promise<{ device: BrowserContext; tab: Page }> {
  const device = await app.newDevice(browser, {
    ...project.device,
    viewport: screen.sizes[0],
    // 失敗させる通信を、Service Worker が受け持たないように
    serviceWorkers: "block",
    ...(screen.touch && { hasTouch: true, isMobile: true, deviceScaleFactor: 2 }),
  });
  await before?.(device);
  return { device, tab: await app.openQuietTab(device, url) };
}

// 幅の変わったことが、欄の高さや、画面からはみ出さない幅に行き渡るまで。測ると次の1枚で行き渡っていた(2026-12-26)ため、その数枚分
const LAID_OUT_MS = 100;

async function resize(tab: Page, size: Screen["sizes"][number]): Promise<void> {
  await tab.setViewportSize(size);
  await tab.waitForTimeout(LAID_OUT_MS);
}

// テーマごとに、狭い順。動きは終わらせてから撮る(ずっと回る印は、始めの所で止まる)
async function shoot(tab: Page, { sizes, themes }: Screen): Promise<Buffer[]> {
  const pictures: Buffer[] = [];
  for (const colorScheme of themes) {
    await tab.emulateMedia({ colorScheme });
    for (const size of sizes) {
      await resize(tab, size);
      pictures.push(await tab.screenshot({ animations: "disabled", scale: "css" }));
    }
  }
  return pictures;
}

// 絵を左から並べて、1枚にして残す
async function saveSheet(device: BrowserContext, pictures: Buffer[], path: string): Promise<void> {
  const sheet = await device.newPage();
  const images = pictures.map(
    (png) => `<img src="data:image/png;base64,${png.toString("base64")}">`,
  );
  await sheet.setContent(
    `<body style="margin: 0"><div style="display: inline-flex; align-items: start; gap: 8px; background: tomato">${images.join("")}</div>`,
  );
  await sheet.locator("div").screenshot({ path });
  await sheet.close();
}

// どの状態にも同じもの
interface Shared {
  project: Tour;
  browser: app.Browser;
  url: string;
  folder: string;
  findings: Findings;
}

async function visit(state: State, screen: Screen, shared: Shared): Promise<void> {
  const { project, folder, findings } = shared;
  const { name, show, before } = state;
  const { device, tab } = await open(shared, screen, before);
  try {
    await project.enter(tab, state);
    await show(tab, device);
    // 押すのに動かしたカーソルが、指の端末にはない見た目(ツールチップ等)を出したままにしないように
    if (screen.touch) await tab.mouse.move(0, 0);
    const pictures = await shoot(tab, screen);
    // 測ると画面を送るため、撮り終えてからにする
    for (const size of screen.sizes) {
      await resize(tab, size);
      for (const [title, measure] of Object.entries(MEASURES)) {
        if (measure === smallTargets && !screen.touch) continue;
        findings.add(title, await measure(tab), `${name} ${size.width}`);
      }
    }
    await saveSheet(device, pictures, join(folder, `${name}-${screen.name}.png`));
  } finally {
    await device.close();
  }
}

async function goThrough(
  project: Tour,
  port: number,
  folder: string,
  states: State[],
): Promise<boolean> {
  // ブラウザを始められなければ、サーバを残さない
  const browser = await app.startBrowser();
  const server = await project.start(port, MINUTES);
  const findings = new Findings(Object.keys(MEASURES));
  const shared = { project, browser, url: server.url, folder, findings };
  const missed: string[] = [];
  const visitAll = async (some: State[]) => {
    for (const state of some)
      for (const screen of SCREENS)
        await visit(state, screen, shared).catch((error) => {
          missed.push(
            `${state.name} ${screen.touch ? "on a phone" : "with a mouse"}: ${failureText(error)}`,
          );
        });
  };
  await visitAll(states.filter(({ empty }) => empty));
  const filled = states.filter(({ empty }) => !empty);
  if (filled.length > 0) {
    try {
      const { device, tab } = await open(shared, SCREENS[1]);
      await project.fill(tab);
      await device.close();
      await visitAll(filled);
    } catch (error) {
      const names = filled.map(({ name }) => name).join(", ");
      missed.push(`${names}, since putting the entries in failed: ${failureText(error)}`);
    }
  }
  await browser.close();
  await server.stop();
  findings.print();
  for (const line of missed) console.error(`Not reached: ${line}`);
  return missed.length === 0;
}

export async function main(args: string[], read: () => Promise<Tour> = readTour): Promise<number> {
  // 使い方に、状態の名前を並べる。ファイルがなければ、そのわけ
  const project = await read().catch((error) => new Error(failureText(error)));
  const isKnown = (name: string) =>
    project instanceof Error || project.states.some((state) => state.name === name);
  const parsed = readArgs(
    {},
    ({ positionals: [port, folder, ...states] }) =>
      /^[1-9]\d*$/.test(port ?? "") && Boolean(folder) && states.every(isKnown),
    args,
  );
  if ("help" in parsed) {
    const states =
      project instanceof Error
        ? `\n${project.message}`
        : project.states.map(({ name }) => name).join(", ") + (parsed.help ? `\n\n${FORM}` : "");
    return showUsage(usage(states), parsed);
  }
  const [port, folder, ...wanted] = parsed.positionals;
  try {
    if (project instanceof Error) throw project;
    app.needPlaywright();
    await project.prepare(Number(port));
    mkdirSync(folder, { recursive: true });
    const states = project.states.filter(
      ({ name }) => wanted.length === 0 || wanted.includes(name),
    );
    return (await goThrough(project, Number(port), resolve(folder), states)) ? 0 : 1;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exit(await main(process.argv.slice(2)));
