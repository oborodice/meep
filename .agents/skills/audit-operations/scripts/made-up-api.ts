// cf deploy が Cloudflare に送るものを見るための、作り物の API。本物の cf deploy をこれに向けて動かし、届いたものを出す。
// 答えるのは、cf 1.2.0 の cf deploy が呼ぶものだけ。知らないものを呼ばれたら、それを知らせて失敗する
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { buffer } from "node:stream/consumers";
import { showUsage } from "../../working-rules/scripts/args.ts";
import {
  type Account,
  CF_ENV,
  cloneFolder,
  idOf,
  readAccount,
  REAL_CF,
  writeAccount,
} from "./stand-in.ts";

const USAGE = `usage: node <skills>/audit-operations/scripts/made-up-api.ts <folder> <argument of cf>…
Called by stand-in.ts while rehearse.ts runs; don't call it yourself.`;

const ACCOUNT_ID = "made-up-account";
const VERSION_ID = "00000000-0000-4000-a000-000000000000";
// 画面のファイルは、もう全部あると答える(中身を送らせない)。そのときに返す JWT は、cf が期限(exp)を読む
const JWT = ["{}", '{"exp":9999999999}', ""]
  .map((part) => Buffer.from(part).toString("base64url"))
  .join(".");

type Binding = { name: string; type: string; text?: string };
// Worker の設定(metadata)と、いっしょに届いたファイル(名前と大きさ)
interface Upload {
  metadata: Record<string, unknown> & { bindings: Binding[] };
  files: string[];
}
interface Call {
  // メソッドと、アカウントより後ろの場所
  line: string;
  // JSON で届いたもの
  json?: Record<string, unknown>;
  upload?: Upload;
}

// 知らない呼び出しの本文は、JSON とは限らない
function parsed(text: string): Record<string, unknown> {
  try {
    return JSON.parse(text);
  } catch {
    return { text };
  }
}

async function readCall(request: IncomingMessage): Promise<Call> {
  const path = request.url!.replace(`/accounts/${ACCOUNT_ID}/`, "").replace(/\?.*/, "");
  const line = `${request.method} ${path}`;
  const body = await buffer(request);
  const type = request.headers["content-type"] ?? "";
  if (type.startsWith("multipart/form-data")) {
    const form = await new Response(body, { headers: { "content-type": type } }).formData();
    const files = [...form.values()]
      .filter((part) => typeof part !== "string")
      .map(({ name, size }) => `${name} (${size} bytes)`);
    const metadata = form.get("metadata");
    if (metadata === null) return { line, json: { files } };
    return { line, upload: { metadata: JSON.parse(String(metadata)), files } };
  }
  return body.length === 0 ? { line } : { line, json: parsed(body.toString()) };
}

interface Answer {
  result?: unknown;
  // 見つからないときに返す番号。cf は、番号でほかの失敗と見分ける
  notFound?: number;
}
const found = (isThere: boolean, result: unknown, notFound: number): Answer =>
  isThere ? { result } : { notFound };

// commit の版が本番に出た
function markDeployed(account: Account, commit: string): void {
  account.deployed = commit;
  account.deployments += 1;
  account.lastDeployedFrom = "wrangler";
}

// 作ったものは account に足し、本番に出た版は、写しで取り出してあるコミット(commit)にする。
// 知らない呼び出しには undefined を返す
function answer({ line, json }: Call, account: Account, commit: string): Answer | undefined {
  const { workers, databases, buckets } = account;
  const [method, area, kind, name = "", ...rest] = line.split(/[ /]/);
  const route = [method, area, kind, name && "*", ...rest].filter(Boolean).join(" ");
  const databaseOf = (index: number) => ({ uuid: idOf(index), name: databases[index] });
  const isDeployed = workers.includes(name);
  switch (route) {
    case "GET workers services *": {
      const script = { tag: "made-up", last_deployed_from: account.lastDeployedFrom };
      return found(isDeployed, { default_environment: { script } }, 10090);
    }
    case "GET workers scripts * deployments": {
      const versions = [{ version_id: VERSION_ID, percentage: 100 }];
      return found(isDeployed, { deployments: [{ id: VERSION_ID, versions }] }, 10007);
    }
    case "GET workers scripts * settings":
      return found(isDeployed, { bindings: [] }, 10007);
    case "GET workers scripts * secrets":
      return found(isDeployed, [], 10007);
    case "GET workers workers *":
      return { result: { subdomain: { enabled: isDeployed, previews_enabled: false } } };
    case "GET workers subdomain":
      return { result: { subdomain: "made-up" } };
    case "GET d1 database":
      return { result: databases.map((_, index) => databaseOf(index)) };
    case "GET d1 database *":
      return found(databases.includes(name), databaseOf(databases.indexOf(name)), 7404);
    case "POST d1 database":
      databases.push(String(json?.name));
      return { result: databaseOf(databases.length - 1) };
    case "GET r2 buckets":
      return { result: { buckets: buckets.map((bucket) => ({ name: bucket })) } };
    case "GET r2 buckets *":
      return found(buckets.includes(name), { name }, 10006);
    case "POST r2 buckets":
      buckets.push(String(json?.name));
      return { result: {} };
    case "POST workers scripts * assets-upload-session":
      return { result: { jwt: JWT, buckets: [] } };
    // 初めてのデプロイ
    case "PUT workers scripts *":
      if (!isDeployed) workers.push(name);
      markDeployed(account, commit);
      return { result: { deployment_id: VERSION_ID, startup_time_ms: 1 } };
    // 2回目から
    case "POST workers scripts * versions":
      return { result: { id: VERSION_ID, resources: { script: {} }, startup_time_ms: 1 } };
    case "POST workers scripts * deployments":
      markDeployed(account, commit);
      return { result: {} };
    case "PATCH workers scripts * script-settings":
    case "PUT workers scripts * schedules":
      return { result: {} };
    case "POST workers scripts * subdomain":
      return { result: { previews_enabled: false, ...json } };
    default:
      return undefined;
  }
}

// 値は JSON で出す(記号や空白が、届いたとおりに見えるように)
const listed = (title: string, entries: [name: string, value: unknown][]) => [
  `  ${title}`,
  ...entries.map(([name, value]) => `    ${name}: ${JSON.stringify(value)}`),
];

function textOf({ line, json, upload }: Call): string {
  if (upload) {
    // パッケージの一覧は、長くて、ほかのものを埋もれさせる
    const { bindings, package_dependencies: _, ...settings } = upload.metadata;
    const secrets = bindings.filter(({ type }) => type === "secret_text");
    const others = bindings.filter(({ type }) => type !== "secret_text");
    return [
      line,
      ...listed(
        "secrets",
        secrets.map(({ name, text }) => [name, text]),
      ),
      ...listed(
        "bindings",
        others.map(({ name, ...binding }) => [name, binding]),
      ),
      ...listed("settings", Object.entries(settings)),
      `  files: ${upload.files.join(", ")}`,
    ].join("\n");
  }
  if (json?.manifest) return `${line}\n  ${Object.keys(json.manifest).length} files, named below`;
  return `${line}\n  ${JSON.stringify(json)}`;
}

// 画面のファイルの名前。長いため、最後に出す(中身は build-contents.ts で見られる)
const appFiles = (sent: Call[]) =>
  sent.flatMap(({ json }) =>
    json?.manifest ? [`The app's files: ${Object.keys(json.manifest).join(" ")}`] : [],
  );

type Env = Record<string, string | undefined>;
// 終わりの番号を返す
export type RunCf = (args: string[], env: Env) => Promise<number>;
const realCf: RunCf = (args, env) =>
  new Promise((resolve, reject) => {
    spawn(process.execPath, [REAL_CF, ...args], { env, stdio: "inherit" })
      .on("error", reject)
      .on("exit", (code) => resolve(code ?? 1));
  });

// 届いたものを sent に、知らない呼び出しを unknown に足していくサーバ
async function startApi(folder: string) {
  const sent: Call[] = [];
  const unknown: string[] = [];
  // git を呼ぶと、動いたコマンドの記録に混ざる。写しはいつもタグを取り出していて、HEAD はコミットそのもの
  const commit = readFileSync(join(cloneFolder(folder), ".git/HEAD"), "utf8").trim();
  const server = createServer(async (request, response) => {
    const call = await readCall(request);
    if (!call.line.startsWith("GET ")) sent.push(call);
    const account = readAccount(folder);
    const answered = answer(call, account, commit);
    writeAccount(folder, account);
    if (!answered) unknown.push(call.line);
    const { result, notFound } = answered ?? { notFound: 0 };
    const success = notFound === undefined;
    const errors = success ? [] : [{ code: notFound, message: "not found by made-up-api.ts" }];
    response.writeHead(success ? 200 : 404, { "content-type": "application/json" });
    response.end(JSON.stringify({ success, errors, messages: [], result }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const stop = () => {
    server.closeAllConnections();
    server.close();
  };
  return { url, sent, unknown, stop };
}

export async function main(
  [folder, ...args]: string[],
  env: Env = process.env,
  runCf = realCf,
): Promise<number> {
  if (folder === undefined || args.length === 0) return showUsage(USAGE, { help: false });
  const { url, sent, unknown, stop } = await startApi(folder);
  try {
    const status = await runCf(args, {
      ...env,
      ...CF_ENV,
      CLOUDFLARE_API_BASE_URL: url,
      CLOUDFLARE_ACCOUNT_ID: ACCOUNT_ID,
      CLOUDFLARE_API_TOKEN: "made-up-token",
    });
    const lines = ["\n== What Cloudflare would have got", ...sent.map(textOf), ...appFiles(sent)];
    console.log([...lines, ""].join("\n"));
    if (unknown.length === 0) return status;
    console.error(
      `made-up-api.ts doesn't know these calls of cf, so what it sent may not be all: ${unknown.join(", ")}`,
    );
    return 1;
  } finally {
    stop();
  }
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
