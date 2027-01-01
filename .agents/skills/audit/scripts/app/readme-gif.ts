// README.md の GIF を作り直す。ビルドしたアプリを PC とスマホの画面で順に使い、操作ごとに1コマずつ写して、ffmpeg でつなぐ
import { copyFileSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Locator, Page } from "playwright";
import { SECOND_MS } from "../../../../../shared/time.ts";
import { readArgs, showUsage } from "../../../working-rules/scripts/args.ts";
import { printFailure } from "../../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../../working-rules/scripts/shell.ts";
import * as app from "./app.ts";
import { attach } from "./files.ts";
import { prepareEmpty } from "./prepare.ts";

const GIF = "docs/meep.gif";

const USAGE = `usage: node <skills>/audit/scripts/app/readme-gif.ts <port>
Builds the app, uses it on a computer and a phone with made-up memos, and writes ${GIF}.
It needs ffmpeg, and draws the text in this computer's fonts.
It deletes this checkout's local data (.cloudflare/state) first: stop a server on that data before. Run it in a worktree without
.dev.vars, whose passphrase would win over the one that it signs in with.`;

// GitHub が README を出す幅(広い画面で約830px)。細かい画面でもぼやけないよう、画素はその2倍で写す
const WIDTH = 830;
const PIXELS = 2;
const GAP = 16;
// PC の幅は、メニューがメモの横に並ぶ、一番狭いもの。狭いほど、README の中で文字が大きく見える
const COMPUTER = { width: 768, height: 560 };
const PHONE = { width: 320, height: 560 };
// 2台と、その間と両端のすき間が、WIDTH に収まる縮め方
const SCALE = (WIDTH - 3 * GAP) / (COMPUTER.width + PHONE.width);

const CATEGORY = "旅行";
const MEMO = "京都で紅葉を見る";
const DELETED = "牛乳を買う";

// 1コマを見せる長さ。目で追える速さにし、全部で十数秒に収める
const TYPED_MS = 120;
const PRESSED_MS = 500;
const SEEN_MS = 1000;
const READ_MS = 1800;
// 最後のコマは長く見せ、くり返しの始まりが、初めからだと分かるようにする
const LAST_MS = 3000;

// file は、コマを置くフォルダの中での名前
type Frame = { file: string; ms: number };
type Record = (port: number, dir: string) => Promise<Frame[]>;

// メモに付ける、山と紅葉の絵
const PICTURE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4" width="400" height="400">
  <path fill="#bfdbfe" d="M0 0h4v4H0z"/><circle cx="3" cy="1" r=".45" fill="#fde68a"/>
  <path fill="#64748b" d="M0 3l1.6-2L4 3.4V4H0z"/>
  <path fill="#ea580c" d="M0 2.8q1-.6 2 .2t2-.1V4H0z"/><path fill="#b91c1c" d="M0 3.4q1.2-.5 2.2.1T4 3.5V4H0z"/>
</svg>`;

// 2台の画面を並べて1枚にする台紙。dot は、押した所に出す印
const STAGE = `<style>
  body { margin: 0; padding: ${GAP}px; display: flex; gap: ${GAP}px; background: #cbd5e1 }
  div { position: relative; display: flex; overflow: hidden; border-radius: 8px }
  div + div { border-radius: 16px; box-shadow: 0 0 0 4px #334155 }
  i { position: absolute; width: 24px; height: 24px; margin: -12px; border-radius: 50%; background: #f97316a6 }
</style>${[COMPUTER, PHONE]
  .map(
    ({ width, height }) => `<div><img width="${width * SCALE}" height="${height * SCALE}"></div>`,
  )
  .join("")}`;

async function draw(browser: app.Browser, svg: string): Promise<Buffer> {
  const page = await browser.newPage({ viewport: { width: 400, height: 400 } });
  await page.setContent(`<style>body { margin: 0 }</style>${svg}`);
  const picture = await page.screenshot();
  await page.close();
  return picture;
}

// 2台の今の画面を並べて写す係。写したコマは frames に貯まる
async function openCamera(browser: app.Browser, tabs: Page[], dir: string) {
  const height = Math.round(COMPUTER.height * SCALE) + 2 * GAP;
  const stage = await browser.newPage({
    viewport: { width: WIDTH, height },
    deviceScaleFactor: PIXELS,
  });
  await stage.setContent(STAGE);
  const frames: Frame[] = [];

  // pressed は、これから押すもの。そこに印を出して写す
  const shoot = async (ms: number, pressed?: Locator): Promise<void> => {
    for (const [i, tab] of tabs.entries()) {
      const screen = (await tab.screenshot()).toString("base64");
      const box = pressed?.page() === tab ? await pressed.boundingBox() : null;
      const dot = box && {
        left: `${(box.x + box.width / 2) * SCALE}px`,
        top: `${(box.y + box.height / 2) * SCALE}px`,
      };
      await stage
        .locator("div")
        .nth(i)
        .evaluate(
          async (device, { screen, dot }) => {
            const image = device.querySelector("img")!;
            image.src = `data:image/png;base64,${screen}`;
            await image.decode();
            device.querySelector("i")?.remove();
            if (dot) Object.assign(device.appendChild(document.createElement("i")).style, dot);
          },
          { screen, dot },
        );
    }
    const file = `${frames.length}.png`;
    await stage.screenshot({ path: join(dir, file) });
    frames.push({ file, ms });
  };
  const press = async (button: Locator): Promise<void> => {
    await shoot(PRESSED_MS, button);
    await button.click();
    // 動いて来た別のボタンに、マウスを載せた色が付かないように、どける
    await button.page().mouse.move(0, 0);
    await button.page().waitForTimeout(app.SETTLE_MS);
  };
  return { frames, shoot, press };
}

// 2台を使い、写したコマを返す
const recordApp: Record = async (port, dir) => {
  const server = await app.startServer(port);
  const browser = await app.startBrowser();
  const openOn = async (options: Parameters<typeof app.newDevice>[1]) => {
    const device = await app.newDevice(browser, { ...options, deviceScaleFactor: PIXELS * SCALE });
    const tab = await app.openTab(device, server.url);
    await app.signIn(tab);
    return tab;
  };
  try {
    const computer = await openOn({ viewport: COMPUTER });
    await app.addCategory(computer, CATEGORY);
    await app.write(computer, "新幹線を予約する");
    await app.goTo(computer, "全てのメモ");
    await app.write(computer, DELETED);
    const phone = await openOn({ ...app.PHONE, viewport: PHONE });
    await app.untilShown(phone, DELETED);
    const picture = await draw(browser, PICTURE);
    const { frames, shoot, press } = await openCamera(browser, [computer, phone], dir);

    await shoot(SEEN_MS);
    await press((await app.openMenu(computer)).getByRole("link", { name: CATEGORY, exact: true }));
    await shoot(PRESSED_MS);
    await app.composerField(computer).click();
    for (const letter of MEMO) {
      await computer.keyboard.type(letter);
      await shoot(TYPED_MS);
    }
    const composer = app.composer(computer);
    await shoot(PRESSED_MS, composer.getByRole("button", { name: "画像を添付", exact: true }));
    await attach(composer, [{ name: "kyoto.png", mimeType: "image/png", buffer: picture }]);
    await composer.getByRole("img").waitFor();
    await computer.waitForTimeout(app.SETTLE_MS);
    await shoot(SEEN_MS);
    await press(composer.getByRole("button", { name: "追加", exact: true }));
    await shoot(SEEN_MS);

    // 足したメモは、開き直すと届く
    await phone.reload();
    await app.untilShown(phone, MEMO);
    await app.imageButton(await app.cardWithBody(phone, MEMO), 1).waitFor();
    await phone.waitForTimeout(app.SETTLE_MS);
    await shoot(SEEN_MS);
    await press(app.trashButton(await app.cardWithBody(phone, DELETED)));
    await shoot(READ_MS);
    await press(app.undoButton(phone));
    await shoot(LAST_MS);
    return frames;
  } finally {
    await browser.close();
    await server.stop();
  }
};

// コマを順に並べた、ffmpeg の concat の一覧(同じフォルダに置く)。最後のコマの長さは、もう1度並べないと効かない
const listOf = (frames: Frame[]): string =>
  [
    ...frames.flatMap(({ file, ms }) => [`file '${file}'`, `duration ${ms / SECOND_MS}`]),
    `file '${frames.at(-1)?.file}'`,
  ].join("\n");

// 途中で止まっても、前の GIF が壊れないよう、できてから gif に写す
function encode(shell: Shell, frames: Frame[], dir: string, gif: string): void {
  const made = join(dir, "made.gif");
  const list = join(dir, "frames.txt");
  writeFileSync(list, listOf(frames));
  // 色は全部のコマから選ぶ。文字の縁がざらつくため、色を混ぜて中間の色に見せることはしない
  const colors = "split[a][b];[a]palettegen[colors];[b][colors]paletteuse=dither=none";
  const input = ["-f", "concat", "-i", list];
  // -loop 0: 終わりなくくり返す。後から README のここまで来た人も、初めから見られるように
  const output = ["-vf", colors, "-loop", "0", made];
  shell.read("ffmpeg", ["-v", "error", ...input, ...output]);
  copyFileSync(made, gif);
}

export async function main(
  args: string[],
  shell: Shell,
  {
    record = recordApp,
    makeTemp = () => mkdtempSync(join(tmpdir(), "readme-gif-")),
    gif = GIF,
  }: { record?: Record; makeTemp?: () => string; gif?: string } = {},
): Promise<number> {
  const parsed = readArgs(
    {},
    ({ positionals: [port = "", ...rest] }) => /^\d+$/.test(port) && rest.length === 0,
    args,
  );
  if ("help" in parsed) return showUsage(USAGE, parsed);
  const port = Number(parsed.positionals[0]);
  let dir: string | undefined;
  const clear = () => dir && rmSync(dir, { recursive: true, force: true });
  // 写す間に止められると(Ctrl-C)、startServer がその場で終わらせ、下の finally を通らない
  process.once("exit", clear);
  try {
    await app.checkPort(port);
    // ないと分かるのが、データを消して写した後にならないように
    shell.read("ffmpeg", ["-version"]);
    prepareEmpty(shell);
    dir = makeTemp();
    const frames = await record(port, dir);
    encode(shell, frames, dir, gif);
    const seconds = frames.reduce((sum, { ms }) => sum + ms, 0) / SECOND_MS;
    console.log(`${gif}: ${seconds} s, ${statSync(gif).size} bytes`);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  } finally {
    clear();
    process.off("exit", clear);
  }
}

// ブラウザやサーバが動いたままでも終わるように、番号を渡して終える
if (import.meta.main) process.exit(await main(process.argv.slice(2), realShell));
