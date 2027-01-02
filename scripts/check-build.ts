// ビルドした物(npm run build の出力)に、アプリが動くのに要る設定が入っているか確かめる。
// テストはビルドした物を動かさないため、ビルドの設定(vite.config.ts・cloudflare.config.ts・public/_headers)が壊れても気づかない
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { readArgs, showUsage } from "./args.ts";
import { printFailure } from "./failure.ts";

const USAGE = "usage: node scripts/check-build.ts";

// npm run build が、Worker と画面のファイルを出す所
const OUTPUT = ".cloudflare/output/v1/workers/default";

type WorkerConfig = {
  assets?: { notFoundHandling?: string; runWorkerFirst?: string[] | boolean };
  triggers?: { type: string; schedule?: string }[];
  env: { DB: { id?: string } };
};

// オフラインで使うファイル。Service Worker 自身はキャッシュしない。
// わざとキャッシュしないファイルができたら、ここで外す
const neededOffline = (path: string) =>
  path === "icon.svg" || (/\.(js|css|html|wasm)$/.test(path) && path !== "sw.js");

// 画面のファイルで、足りないもの
function assetProblems(assets: string): string[] {
  const text = (path: string) => readFileSync(join(assets, path), "utf8");
  const files = readdirSync(assets, { recursive: true, encoding: "utf8" });
  const problems: string[] = [];

  // コメントではなく、ヘッダーの行を読む
  const scriptSources =
    /^\s+Content-Security-Policy:.*script-src ([^;\n]*)/m.exec(text("_headers"))?.[1] ?? "";
  if (files.some((path) => path.endsWith(".wasm")) && !scriptSources.includes("'wasm-unsafe-eval'"))
    problems.push("_headers: script-src lacks 'wasm-unsafe-eval', so no image can be attached");

  const html = text("index.html");
  const placeholders = html.match(/%[A-Z_]+%/g) ?? [];
  if (placeholders.length > 0)
    problems.push(`index.html: no value was filled in for ${placeholders.join(", ")}`);
  // type="module" や defer が付くと、描画の後に動く
  if (!html.includes('<script src="/theme.js"></script>') || !files.includes("theme.js"))
    problems.push("theme.js: missing, or index.html doesn't run it before the first paint");

  // ないと、初めて開いたときに、サインイン画面が出るのが1往復遅れる
  if (!/<link rel="modulepreload"[^>]* href="\/assets\/start-/.test(html))
    problems.push("index.html: doesn't preload the app, so the first visit waits longer for it");

  if (!files.includes("icon.svg")) problems.push("icon.svg: missing, so the tab has no icon");

  if (!files.includes("licenses.txt"))
    problems.push("licenses.txt: missing, so /licenses.txt shows the app");

  // ID が変わると、入れてある端末では別のアプリになり、更新が届かない
  if (JSON.parse(text("manifest.webmanifest")).id !== "/")
    problems.push('manifest.webmanifest: the id isn\'t "/", the one that installed apps have');

  const sw = text("sw.js");
  for (const path of files.filter(neededOffline)) {
    if (!sw.includes(`"url":"${path}"`))
      problems.push(`sw.js: doesn't cache ${path}, so it is missing offline`);
  }
  return problems;
}

// Worker の設定で、違っているもの
function workerProblems({ assets, triggers, env }: WorkerConfig): string[] {
  const problems: string[] = [];
  if (assets?.notFoundHandling !== "single-page-application")
    problems.push("notFoundHandling isn't for a single page, so only / opens the app");
  // true(全部を Worker が先に受ける)も、違っているうちに入る
  if (![assets?.runWorkerFirst].flat().includes("/api/*"))
    problems.push("runWorkerFirst lacks /api/*, so API addresses show the app, or pages don't");
  // 毎日1回(分と時だけが決まっている)
  if (!triggers?.some(({ schedule }) => /^\d+ \d+ \* \* \*$/.test(schedule ?? "")))
    problems.push("no daily trigger, so expired trash and unused images stay");
  if (env.DB.id !== undefined)
    problems.push(`the D1 database has the ID ${env.DB.id}, so the deploy doesn't look it up`);
  return problems.map((problem) => `worker.config.json: ${problem}`);
}

// output は、ビルドの出力のフォルダ。終わりの番号を返す
export function main(args: string[], output: string): number {
  const read = readArgs({}, (parsed) => parsed.positionals.length === 0, args);
  if ("help" in read) return showUsage(USAGE, read);
  try {
    const config = join(output, "worker.config.json");
    if (!existsSync(config)) throw new Error(`No ${config}: run \`npm run build\` first`);
    const problems = [
      ...assetProblems(join(output, "assets")),
      ...workerProblems(JSON.parse(readFileSync(config, "utf8"))),
    ];
    if (problems.length > 0) throw new Error(problems.join("\n"));
    console.log("The build has the settings that the app needs.");
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), OUTPUT);
