// 測るアプリの使い方を書いた、プロジェクトのファイルの形
import type { BrowserContextOptions, Page } from "playwright";
import { FORM_END, readProjectFile } from "../../audit/scripts/app/project-file.ts";

const FILE = ".agents/project/audit-performance/app.ts";

// 操作を測る道具。プロジェクトのファイルは、スキルのものを読み込めないため、渡す
export interface Tools {
  // act を1度行って測る。同じ name のものは、まとめて1行に出す
  measure: (name: string, act: () => Promise<unknown>) => Promise<void>;
  // act を続けて行う。n は何回目か(0から)。初めの1回は、コードを読み込んで整える時間が入るため、測らない。
  // before は、act の前に毎回する、測らないこと
  repeat: (
    name: string,
    act: (n: number) => Promise<unknown>,
    before?: () => Promise<unknown>,
  ) => Promise<void>;
  // 画面の処理が一段落するまで待つ
  untilQuiet: (tab: Page) => Promise<void>;
  scrollTo: (tab: Page, end: "top" | "bottom") => Promise<void>;
}

// サーバに送って測るもの。run の n は何回目か(0から)。before は、初めの1回の前にすること
export interface Job {
  name: string;
  run: (n: number) => Promise<unknown>;
  before?: () => Promise<unknown>;
}

// D は、fill が返す、入れたもの
export interface App<D = unknown> {
  few: number;
  many: number;
  prepare: (port: number) => unknown;
  fill: (entries: number) => D | Promise<D>;
  start: (port: number, minutes: number) => Promise<{ url: string; stop: () => Promise<unknown> }>;
  device?: BrowserContextOptions;
  prepareTab?: (tab: Page) => Promise<unknown>;
  firstScreen: string;
  entry: string;
  signIn: (tab: Page) => Promise<unknown>;
  openFilled: (tab: Page, url: string, data: D) => Promise<unknown>;
  arrivals: Record<string, (tab: Page, data: D) => Promise<unknown>>;
  screens: ((tab: Page) => Promise<unknown>)[];
  actions: Record<string, (tab: Page, tools: Tools) => Promise<unknown>>;
  requests: (url: string, data: D) => Promise<Job[]>;
  usageTest: { path: string; project: string; counts: string };
}

export const FORM = `${FILE} tells these scripts how to use the project's app, with little data and with
that of years. Each script names what it lacks. It exports, with Page as in Playwright:
  few, many                    how many entries the two are
  prepare(port)                stops when the port is taken, deletes the local data and builds the app
  fill(entries)                with the server stopped, puts so many in place of the local data; what it
                               returns comes back below as data
  start(port, minutes)         serves what was built: { url, stop() }. The server ends with the script, also
                               when that fails or is stopped, and after that time at the latest
  device                       if needed, options of every browser context, such as { locale: "de-DE" }
  prepareTab(page)             if needed, what to do with a new page before it opens the app
  firstScreen                  a selector of what someone sees who isn't signed in
  entry                        a selector of an entry in the list
  signIn(page)                 on the first screen, signs in and waits until that is done
  openFilled(page, url, data)  opens the app on a device that has all entries already, and waits for one
  arrivals                     what a new device waits for after signing in: { "first entry shown": (page, data) => … }
  screens                      functions (page) => … that go to one screen each, the last one to the first screen
  actions                      groups of what to measure in use: { edit: async (page, { measure, repeat, untilQuiet, scrollTo }) => … }
                                 measure(name, act), repeat(name, act, before), scrollTo(page, "top" or "bottom")
  requests(url, data)          for Cloudflare Workers, what to send to the server: a list of { name, run(n), before() }
  usageTest                    for D1 and R2, { path, project, counts }: where a temporary test of the Worker goes,
                               its project in Vitest, and the file whose measure(countUsage) returns a list of
                               { name, entries, bytes, and the usage }
${FORM_END}`;

// names は、そのスクリプトが使うもの
export const readApp = (...names: (keyof App)[]): Promise<App> =>
  readProjectFile<App>(FILE, FORM, names);
export type ReadApp = typeof readApp;
