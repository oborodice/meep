// 監査のエージェントが、ビルドしたアプリを動かし、本物のブラウザで使うための道具。使い方は ../running-the-app.md。
// 下の、どのアプリでも使える道具(端末・タブ・待つこと)と同じ役目のものが、スキル(audit)の側にもある: どちらも、相手なしで動くように
// 手の動きは input.ts、ファイルを渡すのは files.ts、失敗は failures.ts が受け持つ。
// 端末は Playwright のブラウザの context 1つ、タブはその中の page 1つにする
// (context ごとに、Cookie・IndexedDB・ロック・Service Worker が分かれるため)
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import {
  chromium,
  devices,
  type BrowserContext,
  type BrowserContextOptions,
  type CDPSession,
  type LaunchOptions,
  type Locator,
  type Page,
} from "playwright";
import { MINUTE_MS } from "#shared/time";
import { memoName } from "../../../../src/lib/memos/card/memo-name.ts";
import { BUILD_ID_ENV } from "../../../../vite/build-id.ts";
import { realShell } from "../../../../scripts/shell.ts";
import { BUILD, prepareEmpty } from "./prepare.ts";
import { signInRefusal } from "./sign-in-refusal.ts";

export const PASSPHRASE = "local";
export const API_TOKEN = "local";
// 画面の操作が進まないとき、あきらめるまで。決まりはなく、できた操作のうち一番遅かったもの
// (2.5秒。audit-sync のでたらめな操作を3回測った。2026-12-24)の4倍にした
const ACTION_TIMEOUT_MS = 10_000;
// サーバが応えるか・画面に出たかを、見に行く間隔。短く待てれば足りるため、選んだ値
const POLL_MS = 200;
// つながっても何も答えないポートを、使われているとみなすまで。手元では、答えるか断るかがすぐに分かるため、選んだ値
const SILENCE_MS = 2000;
// 画面の動き・色の移り変わり(一番長いもので0.3秒)が終わるまで待つ時間
export const SETTLE_MS = 400;
// この幅(Tailwind の md。ブラウザの文字の大きさに合わせて動く)から、メニューがメモの横に並ぶ。狭ければ、ボタンで引き出す
const MENU_BESIDE = "(min-width: 48rem)";
// 今の版の印を送る見出し。shared/build.ts の BUILD_HEADER と同じ
// (あちらは、ビルドのときに決まる値がないと読み込めないため、書き写す)
export const BUILD_HEADER = "x-meep-build";
export const SIGN_IN_PATH = "/api/app/auth/sign-in";

const urlOf = (port: number) => `http://localhost:${port}`;

export type Server = { url: string; stop: () => Promise<void> };

// fetch の失敗の cause が、誰も受け付けていないというものか。localhost のアドレスがいくつもあって、
// どれにもつながらなければ、それぞれの失敗を errors に持つ(IPv6 のない PC では、断られたものだけとは限らない)
const isNobodyThere = (cause?: { code?: string; errors?: unknown[] }) =>
  cause?.code === "ECONNREFUSED" || cause?.errors !== undefined;

// 使えないポートなら、理由を付けて投げる: もう何かが動いているもの(前の回の残り・ほかの担当のサーバを、相手にしないように)、
// サーバが動いても、Node.js の fetch がつなぐ前に断るもの(6000 等)、大きすぎる数、空いているものをシステムが選ぶ 0。
// startServer も呼ぶが、手元のデータを消すスクリプトは、消す前にも呼ぶ
export async function checkPort(port: number): Promise<void> {
  const reason =
    port === 0
      ? "the system would pick another"
      : await fetch(urlOf(port), {
          redirect: "manual",
          signal: AbortSignal.timeout(SILENCE_MS),
        }).then(
          () => "it is taken",
          // 時間切れには、cause がない
          ({ cause }) => (isNobodyThere(cause) ? undefined : (cause?.message ?? "it is taken")),
        );
  if (reason !== undefined) throw new Error(`Choose another port than ${port}: ${reason}`);
}

// 空のデータから用意し、ビルドする。使えないポートなら、手元のデータを消す前に投げる
export async function prepareOn(port: number, shell = realShell): Promise<void> {
  await checkPort(port);
  prepareEmpty(shell);
}

// ビルドしてあるアプリ(dev なら、ビルドしていない開発用のもの)を出し、応えるようになったら返す。
// 使えないポートなら投げる(checkPort)。
// スクリプトが失敗しても、止められても、サーバを残さない。minutes を過ぎたら、スクリプトごと終わらせる
// (既定は、一番長い audit-sync のでたらめな操作が、ビルドも入れて2分余りで終わったため、その倍ほど。2026-12-24)
export async function startServer(
  port: number,
  { dev = false, minutes = 5, passphrase = PASSPHRASE } = {},
): Promise<Server> {
  await checkPort(port);
  const url = urlOf(port);
  const answers = () =>
    fetch(`${url}/api/health`).then(
      ({ ok }) => ok,
      () => false,
    );
  const server = spawn(
    process.execPath,
    ["node_modules/.bin/vite", dev ? "dev" : "preview", "--port", String(port), "--strictPort"],
    {
      env: {
        ...process.env,
        PASSPHRASE: passphrase,
        API_TOKEN,
        // 外につなげないと、起動のたびに、失敗に見えるエラーを出すため、Cloudflare に尋ねさせない(アプリは使わない)
        CLOUDFLARE_CF_FETCH_ENABLED: "false",
        // 開発用のものにも、ビルドと同じ名前を付ける。付けないと、起動のたびに違う名前になり、sendMemos が 409 で断られる
        [BUILD_ID_ENV]: BUILD,
      },
      stdio: ["ignore", "ignore", "inherit"],
    },
  );
  const exited = once(server, "exit");
  process.on("exit", () => server.kill());
  // 外から止められたとき(timeout コマンド・Ctrl-C)も、上の exit を通す
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.once(signal, () => process.exit(1));
  setTimeout(() => {
    console.error(`Stopped after ${minutes} minutes`);
    process.exit(1);
  }, minutes * MINUTE_MS).unref();
  while (!(await answers())) {
    if (server.exitCode !== null) throw new Error(`The server on port ${port} stopped`);
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  return {
    url,
    stop: async () => {
      server.kill();
      await exited;
    },
  };
}

// args は、Chromium の起動の引数。options は、Playwright の launch のほかの設定
export const startBrowser = (args: string[] = [], options: Omit<LaunchOptions, "args"> = {}) =>
  chromium.launch({ ...options, args });

export type Browser = Awaited<ReturnType<typeof startBrowser>>;

// アプリを使う人のいる所。スキルの newDevice や newWatchedDevice で端末を作るときは、これを渡す
export const IN_JAPAN: BrowserContextOptions = { locale: "ja-JP", timezoneId: "Asia/Tokyo" };

// 指で触る、画面の狭いスマホ。newDevice に渡す
export const PHONE: BrowserContextOptions = devices["Pixel 7"];

// 何も保存していない、サインインもしていない端末
export async function newDevice(
  browser: Browser,
  options: BrowserContextOptions = {},
): Promise<BrowserContext> {
  const device = await browser.newContext({ ...IN_JAPAN, ...options });
  device.setDefaultTimeout(ACTION_TIMEOUT_MS);
  return device;
}

// 端末のタブを開く。わざと失敗を起こすときは、例外だけを出す
export async function openQuietTab(
  device: BrowserContext,
  url: string,
  name = "tab",
  prepare: (tab: Page) => void = () => {},
): Promise<Page> {
  const tab = await device.newPage();
  prepare(tab);
  tab.on("pageerror", (error) => console.log(`[${name}] exception:`, error));
  await tab.goto(url);
  return tab;
}

// コンソールの警告とエラーも、どのタブのものか分かるように名前を付けて出すタブ
export const openTab = (device: BrowserContext, url: string, name = "tab"): Promise<Page> =>
  openQuietTab(device, url, name, (tab) =>
    tab.on("console", (message) => {
      if (["warning", "error"].includes(message.type())) console.log(`[${name}] ${message.text()}`);
    }),
  );

// 開発者ツールとのつながりは、タブごとに1つを使い続ける(閉じると、オフラインの再現 context.setOffline まで解けるため)
const sessions = new WeakMap<Page, CDPSession>();
export async function devtoolsOf(tab: Page): Promise<CDPSession> {
  const session = sessions.get(tab) ?? (await tab.context().newCDPSession(tab));
  sessions.set(tab, session);
  return session;
}

// ready が真になるまで待つ。ならなければ、reason で投げる
export async function waitUntil(
  tab: Page,
  ready: () => Promise<boolean>,
  reason: string,
): Promise<void> {
  const deadline = Date.now() + ACTION_TIMEOUT_MS;
  while (!(await ready())) {
    if (Date.now() > deadline) throw new Error(reason);
    await tab.waitForTimeout(POLL_MS);
  }
}

// 下の道具が、決まった名前の欄やボタンを探すときは、exact を付ける。カテゴリの行のボタンの名前(「買い物」の名前を変更 等)に、
// 探す文字を含むカテゴリの名前が入っていることがあるため

// 新しいメモを書く所(ダイアログにも form があるため、本文の欄を持つもの)と、その本文の欄
export const composer = (tab: Page) => tab.locator("form:has(textarea)");
export const composerField = (tab: Page) => tab.getByLabel("メモを入力", { exact: true });

// カテゴリを作るときと、名前を変えるときの欄。変えるときは、後ろにカテゴリの名前が付くため、exact ではなく、初めの文字で探す
// (行のボタンの名前は「 で始まるため、当たらない)
export const categoryNameField = (tab: Page) => tab.getByLabel(/^カテゴリの名前/);

export const passphraseField = (tab: Page) => tab.getByLabel("パスフレーズ", { exact: true });

// パスフレーズを入れて、サインインのボタンを押す。結果は待たない
export async function submitPassphrase(tab: Page, passphrase: string): Promise<void> {
  await passphraseField(tab).fill(passphrase);
  await tab.getByRole("button", { name: "サインイン", exact: true }).click();
}

// 断られたら、すぐに、その理由で投げる
export async function signIn(tab: Page, passphrase = PASSPHRASE): Promise<void> {
  // 前に送った違うパスフレーズの答えが、まだ届いていないことがある。それと取り違えないように、送った中身も見る
  const answer = tab.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === SIGN_IN_PATH &&
      response.request().postDataJSON().passphrase === passphrase,
  );
  // 欄かボタンが見つからないときは、答えが来ないことではなく、見つからないものの名前で投げる
  answer.catch(() => {});
  await submitPassphrase(tab, passphrase);
  const response = await answer;
  if (!response.ok())
    throw new Error(signInRefusal(response.status(), response.headers()["retry-after"]));
  await composerField(tab).waitFor();
}

// オフラインでも開けるように、Service Worker が動き出すのを待ってから読み直す(サインインのすぐ後は、まだ動いていないことがある)。
// 読み直した画面は、初めから Service Worker が受け持つ
export async function reloadWithServiceWorker(tab: Page): Promise<void> {
  const isActive = () =>
    tab.evaluate(
      async () => (await navigator.serviceWorker.getRegistration())?.active?.state === "activated",
    );
  await waitUntil(tab, isActive, "No Service Worker started");
  await tab.reload();
}

// 今出ているダイアログ(閉じているものも、画面の中にはある)
export const dialog = (tab: Page) => tab.locator("dialog[open]");

export async function openSettings(tab: Page): Promise<Locator> {
  await tab.getByRole("button", { name: "設定", exact: true }).click();
  const settings = tab.getByRole("group", { name: "設定" });
  await settings.waitFor();
  return settings;
}

// サインアウトするかを確かめるダイアログを出す
export async function askSignOut(tab: Page): Promise<void> {
  const settings = await openSettings(tab);
  await settings.getByRole("button", { name: "サインアウト", exact: true }).click();
  await dialog(tab).waitFor();
}

// 確かめに答えた所で返る(終わるまで待たない)。送れていないもの・書きかけがあると、もう一度確かめが出る(「削除してサインアウト」)
export async function signOut(tab: Page): Promise<void> {
  await askSignOut(tab);
  await dialog(tab).getByRole("button", { name: "サインアウト", exact: true }).click();
}

// 狭い画面では、まだなら引き出してから、メニューを返す(引き出してあるときに押すと、閉じてしまう)。
// 見えているかでは決めない。閉じる動きの間も見えているため
export async function openMenu(tab: Page): Promise<Locator> {
  const menu = tab.getByRole("navigation", { name: "メニュー" });
  if (!(await tab.evaluate((beside) => matchMedia(beside).matches, MENU_BESIDE))) {
    const opener = tab.getByRole("button", { name: "メニュー", exact: true });
    if ((await opener.getAttribute("aria-expanded")) !== "true") await opener.click();
  }
  await menu.waitFor();
  return menu;
}

// メニューから、その名前の画面(「全てのメモ」「ゴミ箱」・カテゴリ)に移る。着いたかは見出しで見るため、もう開いている画面なら、何かが変わるのを待たずに返る
export async function goTo(tab: Page, name: string): Promise<void> {
  const menu = await openMenu(tab);
  await menu.getByRole("link", { name, exact: true }).click();
  await tab.getByRole("heading", { name, exact: true }).waitFor();
}

export const addCategoryButton = (place: Page | Locator) =>
  place.getByRole("button", { name: "カテゴリを追加", exact: true });

// メニューの、カテゴリの名前を変えるボタンと、削除するボタン。name を渡さなければ、全てのカテゴリのもの
const ofCategory = (name?: string) => (name === undefined ? "」" : `「${name}」`);
export const renameCategoryButton = (menu: Locator, name?: string) =>
  menu.getByRole("button", { name: `${ofCategory(name)}の名前を変更` });
export const deleteCategoryButton = (menu: Locator, name?: string) =>
  menu.getByRole("button", { name: `${ofCategory(name)}を削除` });

// カテゴリを作る。作ると、その画面に移る
export async function addCategory(tab: Page, name: string): Promise<void> {
  const menu = await openMenu(tab);
  await addCategoryButton(menu).click();
  await categoryNameField(tab).fill(name);
  await tab.keyboard.press("Enter");
  await tab.getByRole("heading", { name, exact: true }).waitFor();
}

export async function write(tab: Page, body: string): Promise<void> {
  await composerField(tab).fill(body);
  await tab.getByRole("button", { name: "追加", exact: true }).click();
}

// 新しい版に切り替える(古くなったタブに出る知らせのボタン)
export const update = (tab: Page) =>
  tab.getByRole("button", { name: "更新する", exact: true }).first().click();

// 送れるメモの項目。shared/api.ts の MemoPatch と同じ形だが、型を読み込めないため書き写す
// (shared/ の拡張子のない import は、ここの型チェックでは解決できない)。形がずれれば、サーバが断って投げる
type MemoFields = {
  body: string;
  createdAt: number;
  updatedAt: number;
  trashedAt: number | null;
  categoryId: string | null;
  images: { id: string; width: number; height: number; type: "image/webp" }[];
};

// 画面を通さず、サインインしているタブの Cookie で、サーバに直接メモを送り、その ID を返す。画面には次の受け取りで届く。
// id がなければ新しいメモを作り(前のものほど新しい)、今あるメモの id なら、渡した項目だけを変える。
// build は、今動いているビルドに付けた MEEP_BUILD_ID
export async function sendMemos(
  tab: Page,
  memos: (Partial<MemoFields> & { id?: string })[],
  build = BUILD,
): Promise<string[]> {
  const { origin } = new URL(tab.url());
  const now = Date.now();
  const ids: string[] = [];
  for (const [i, { id = randomUUID(), ...fields }] of memos.entries()) {
    const at = fields.createdAt ?? now - i * MINUTE_MS;
    const response = await tab.request.patch(`${origin}/api/app/memos/${id}`, {
      headers: { [BUILD_HEADER]: build },
      data: {
        body: "",
        createdAt: at,
        updatedAt: at,
        trashedAt: null,
        categoryId: null,
        images: [],
        ...fields,
        changed: [...new Set([...Object.keys(fields), "updatedAt"])],
        changeToken: randomUUID(),
      },
    });
    if (!response.ok()) throw new Error(`${response.status()} ${await response.text()}`);
    ids.push(id);
  }
  return ids;
}

// カードの本文の欄(上から)。1つのカードを渡すと、その欄
export const cards = (place: Page | Locator) =>
  place.getByRole("textbox", { name: "メモ", exact: true });

// カード。端末かサーバから読めるまで出ない
export const CARD = "article[data-memo-id]";

// 本文の初めに text のあるカード。いくつもあれば、一番上のもの。
// カードのボタンの名前(「牛乳を買う」を削除 等)で探す。初めのかぎは、途中に text のあるものに合わないように残す。
// 名前に入る所(memoName。最初の行の20文字)より後は見ない
export function cardOf(tab: Page, text: string): Locator {
  const name = memoName({ body: text, images: [] });
  // 何も書いていないメモの名前には、かぎがない
  const beginning = name.startsWith("「") ? name.replace(/」$/, "") : new RegExp(`^${name}[をの]`);
  return tab
    .locator(CARD)
    .filter({ has: tab.getByRole("button", { name: beginning }) })
    .first();
}

export const cardWithId = (tab: Page, id: string) => tab.locator(`article[data-memo-id="${id}"]`);

// カードを、ゴミ箱に移すボタン。名前は、メモの名前(src/lib/memos/card/memo-name.ts)に「を削除」を付けたもの。
// 選んでいるカードには、画像を外すボタン(「画像1を削除」)もある
export const trashButton = (card: Locator) =>
  card.getByRole("button", { name: /^(「.*」|空のメモ|画像だけのメモ)を削除$/ });

// ゴミ箱に移した後・カードの画像を外した後の知らせのボタン。両方の知らせが出ていると、2つに当たる(見分けるなら [data-undo-trash]・[data-undo-removed])
export const undoButton = (tab: Page) => tab.getByRole("button", { name: "元に戻す", exact: true });

// ゴミ箱のカードの、元に戻すボタン
export const restoreButton = (card: Locator) => card.getByRole("button", { name: /を復元$/ });

// ゴミ箱のカードの、完全に削除するボタン
export const deleteForeverButton = (card: Locator) =>
  card.getByRole("button", { name: /を完全削除$/ });

// カードの position 枚目の画像を、大きく見るボタン
export const imageButton = (card: Locator, position: number) =>
  card.getByRole("button", { name: `の画像${position}を拡大表示` });

// 本文がちょうど body のカードが出るまで待つ。通信をあきらめた後等、長くかかるものを待つときは、timeout(ミリ秒)を渡す
export const untilShown = (tab: Page, body: string, timeout?: number) =>
  tab.waitForFunction(
    ({ card, body }) =>
      [...document.querySelectorAll<HTMLTextAreaElement>(`${card} textarea`)].some(
        ({ value }) => value === body,
      ),
    { card: CARD, body },
    { timeout },
  );

// 画面に出ているメモの本文(上から)
export const shown = (tab: Page): Promise<string[]> =>
  cards(tab).evaluateAll((bodies) => bodies.map((body) => (body as HTMLTextAreaElement).value));

// 画面の下に重ねて出ている知らせの文字(画面で上のものから。文書の順とは違うことがある)。読み上げだけに伝えるものは入らない
export const notices = (tab: Page): Promise<string[]> =>
  tab
    .locator(".toast .alert")
    .evaluateAll((alerts) =>
      alerts
        .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
        .map((alert) => (alert as HTMLElement).innerText.replace(/\s+/g, " ")),
    );

export const sync = (tab: Page) => tab.getByRole("button", { name: "同期", exact: true }).click();

// 本文がちょうど body のカード。まだ出ていなければ、出るのを待つ(ほかの端末・タブから届くまで)。
// 本文が変わっても、並びが変わっても、同じカードを指す
export async function cardWithBody(tab: Page, body: string): Promise<Locator> {
  let id: string | undefined;
  const isShown = async () => {
    id = await tab.locator(CARD).evaluateAll((cards, body) => {
      const found = cards.find((card) => card.querySelector("textarea")?.value === body);
      return found?.getAttribute("data-memo-id") ?? undefined;
    }, body);
    return id !== undefined;
  };
  await waitUntil(tab, isShown, `No memo "${body}" on the screen`);
  return cardWithId(tab, id!);
}

// 本文が before のメモを直し、カードから離れる(間を置かずに保存し、後から届いたものがすぐ出るように)
export async function edit(tab: Page, before: string, after: string): Promise<void> {
  const field = cards(await cardWithBody(tab, before));
  await field.fill(after);
  await field.blur();
}
