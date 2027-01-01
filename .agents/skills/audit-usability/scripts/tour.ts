// アプリを、決まった状態(states.ts)ごとに、4つの幅で開き、並べた絵を残し、測ったことをまとめて出す。
// 見つけた物がよいかどうかは決めない。使い方は .agents/project/audit-usability.md
import { join, resolve } from "node:path";
import type { BrowserContext, Page } from "playwright";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { failureText, printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import * as app from "../../../project/audit/scripts/app.ts";
import { prepareEmpty } from "../../../project/audit/scripts/prepare.ts";
import { Findings } from "./findings.ts";
import { coveredText, cutText, nearlyAligned, smallTargets } from "./look.ts";
import { fill, STATES, type State } from "./states.ts";

const USAGE = `usage: node <skills>/audit-usability/scripts/tour.ts <port> <folder> [<state>…]
Deletes the local data and builds the app, then opens each state on a phone (320 and 390px wide)
and with a mouse (768 and 1440px), and prints what it measured. Saves two pictures of each state:
<folder>/<state>-phone.png, both widths in both themes, and -wide.png, both in the light theme.
Takes about five minutes; stop a server on that data before. Without a state, it goes through all:
${STATES.map(({ name }) => name).join(", ")}`;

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

async function open(
  browser: app.Browser,
  url: string,
  screen: Screen,
  { signedOut, before, empty }: Partial<State> = { empty: true },
) {
  const withMemos = !signedOut && !empty;
  const device = await app.newDevice(browser, {
    viewport: screen.sizes[0],
    // 失敗させる通信を、Service Worker が受け持たないように
    serviceWorkers: "block",
    ...(screen.touch && { hasTouch: true, isMobile: true, deviceScaleFactor: 2 }),
  });
  await before?.(device);
  const tab = await app.openQuietTab(device, url);
  if (!signedOut) await app.signIn(tab);
  // メモが届く前に起こした失敗は、メモのない画面に出てしまう
  if (withMemos) await tab.locator(app.CARD).first().waitFor();
  // 一番上のメモの、並んだ4枚の画像が出るまで
  if (withMemos && !before) await tab.locator(`${app.CARD} img`).nth(3).waitFor();
  return { device, tab };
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
interface Tour {
  browser: app.Browser;
  url: string;
  folder: string;
  findings: Findings;
}

async function visit(state: State, screen: Screen, tour: Tour): Promise<void> {
  const { browser, url, folder, findings } = tour;
  const { name, show } = state;
  const { device, tab } = await open(browser, url, screen, state);
  try {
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

async function tour(port: number, folder: string, states: State[]): Promise<boolean> {
  const server = await app.startServer(port, { minutes: MINUTES });
  const browser = await app.startBrowser();
  const findings = new Findings(Object.keys(MEASURES));
  const shared = { browser, url: server.url, folder, findings };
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
      const { device, tab } = await open(browser, server.url, SCREENS[1]);
      await fill(tab);
      await device.close();
      await visitAll(filled);
    } catch (error) {
      const names = filled.map(({ name }) => name).join(", ");
      missed.push(`${names}, since putting the memos in failed: ${failureText(error)}`);
    }
  }
  await browser.close();
  await server.stop();
  findings.print();
  for (const line of missed) console.error(`Not reached: ${line}`);
  return missed.length === 0;
}

export async function main(args: string[], shell: Shell): Promise<number> {
  const names = STATES.map(({ name }) => name);
  const read = readArgs(
    {},
    ({ positionals: [port, folder, ...states] }) =>
      /^[1-9]\d*$/.test(port ?? "") &&
      Boolean(folder) &&
      states.every((name) => names.includes(name)),
    args,
  );
  if ("help" in read) return showUsage(USAGE, read);
  const [port, folder, ...wanted] = read.positionals;
  try {
    await app.checkPort(Number(port));
    prepareEmpty(shell);
    shell.read("mkdir", ["-p", folder]);
    const states = STATES.filter(({ name }) => wanted.length === 0 || wanted.includes(name));
    return (await tour(Number(port), resolve(folder), states)) ? 0 : 1;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exit(await main(process.argv.slice(2), realShell));
