import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { main, type RunCf } from "./made-up-api.ts";
import { CF_ENV, readAccount, REAL_CF, writeAccount } from "./stand-in.ts";

const COMMIT = "0123456789abcdef";
let folder: string;
// 写しに、コミットを取り出してあることにする
const checkOut = (commit: string) => writeFileSync(join(folder, "clone/.git/HEAD"), `${commit}\n`);
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "made-up-api-test-"));
  mkdirSync(join(folder, "clone/.git"), { recursive: true });
  checkOut(COMMIT);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => rmSync(folder, { recursive: true }));

const printed = () => vi.mocked(console.log).mock.lastCall?.[0];

type Ask = (method: string, path: string, body?: unknown) => Promise<unknown>;
// cf の代わりに calls を動かす。ask は、返ってきた result か、見つからないときの番号を返す
function deploying(calls: (ask: Ask) => Promise<unknown>, status = 0): Promise<number> {
  const runCf: RunCf = async (_, env) => {
    await calls(async (method, path, body) => {
      const url = `${env.CLOUDFLARE_API_BASE_URL}/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/${path}`;
      const response = await fetch(url, {
        method,
        body: body instanceof FormData || body instanceof Blob ? body : JSON.stringify(body),
      });
      const { success, result, errors } = await response.json();
      expect(success).toBe(response.ok);
      return success ? result : errors[0].code;
    });
    return status;
  };
  return main([folder, "deploy"], {}, runCf);
}

function worker(metadata: unknown): FormData {
  const form = new FormData();
  form.set("metadata", JSON.stringify(metadata));
  form.set("index.js", new File(["12345"], "index.js", { type: "application/javascript+module" }));
  return form;
}

it.each([
  ["初めてのデプロイ", "PUT", "workers/scripts/meep"],
  ["2回目からのデプロイ", "POST", "workers/scripts/meep/versions"],
])(
  "%sで届いた秘密の値・つなぐ先・設定を、届いたとおりに分け、長いパッケージの一覧を除いて出す",
  async (_, method, path) => {
    const secret = ` it's "a" \\ $b #c `;
    const upload = worker({
      package_dependencies: [{ name: "svelte" }],
      observability: { enabled: true },
      bindings: [
        { name: "PASSPHRASE", type: "secret_text", text: secret },
        { name: "DB", type: "d1", database_id: "an-id" },
      ],
    });
    expect(await deploying((ask) => ask(method, `${path}?bindings_inherit=strict`, upload))).toBe(
      0,
    );
    expect(printed()).toBe(`
== What Cloudflare would have got
${method} ${path}
  secrets
    PASSPHRASE: ${JSON.stringify(secret)}
  bindings
    DB: {"type":"d1","database_id":"an-id"}
  settings
    observability: {"enabled":true}
  files: index.js (5 bytes)
`);
  },
);

it("ほかに書き込むものは JSON で、画面のファイルは名前だけを最後に出し、読むだけのものは出さない", async () => {
  const manifest = { "/index.html": { hash: "a", size: 1 }, "/sw.js": { hash: "b", size: 2 } };
  const status = await deploying(async (ask) => {
    await ask("GET", "workers/subdomain");
    await ask("POST", "workers/scripts/meep/assets-upload-session", { manifest });
    await ask("PUT", "workers/scripts/meep/schedules", [{ cron: "0 19 * * *" }]);
  });
  expect(status).toBe(0);
  expect(printed()).toBe(`
== What Cloudflare would have got
POST workers/scripts/meep/assets-upload-session
  2 files, named below
PUT workers/scripts/meep/schedules
  [{"cron":"0 19 * * *"}]
The app's files: /index.html /sw.js
`);
});

it("cf が答えから読むものを返す", async () => {
  const answers: Record<string, any> = {};
  const status = await deploying(async (ask) => {
    const calls: [method: string, path: string, body?: unknown][] = [
      ["GET", "workers/subdomain"],
      ["GET", "workers/workers/meep"],
      ["POST", "d1/database", { name: "meep" }],
      ["POST", "workers/scripts/meep/assets-upload-session", { manifest: {} }],
      ["PUT", "workers/scripts/meep", worker({ bindings: [] })],
      ["POST", "workers/scripts/meep/versions", worker({ bindings: [] })],
      ["POST", "workers/scripts/meep/deployments", {}],
      ["PATCH", "workers/scripts/meep/script-settings", {}],
      ["POST", "workers/scripts/meep/subdomain", { enabled: true }],
    ];
    for (const [method, path, body] of calls) {
      answers[`${method} ${path}`] = await ask(method, path, body);
    }
    answers.again = await ask("GET", "workers/workers/meep");
  });
  expect(status).toBe(0);
  const version = expect.stringMatching(/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/);
  expect(answers).toEqual({
    "GET workers/subdomain": { subdomain: "made-up" },
    "GET workers/workers/meep": { subdomain: { enabled: false, previews_enabled: false } },
    "POST d1/database": { uuid: "00000000-0000-4000-9000-000000000000", name: "meep" },
    // 送ってほしいファイルはない
    "POST workers/scripts/meep/assets-upload-session": { jwt: expect.any(String), buckets: [] },
    "PUT workers/scripts/meep": { deployment_id: version, startup_time_ms: 1 },
    "POST workers/scripts/meep/versions": {
      id: version,
      resources: { script: {} },
      startup_time_ms: 1,
    },
    "POST workers/scripts/meep/deployments": {},
    "PATCH workers/scripts/meep/script-settings": {},
    "POST workers/scripts/meep/subdomain": { enabled: true, previews_enabled: false },
    again: { subdomain: { enabled: true, previews_enabled: false } },
  });
  const { jwt } = answers["POST workers/scripts/meep/assets-upload-session"];
  const { exp } = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString());
  expect(exp).toBeGreaterThan(Date.now() / 1000);
});

it("作った Worker・D1・R2 を、次のデプロイまで覚え、ないものは cf が見分ける番号で断る", async () => {
  const paths = [
    "workers/services/meep",
    "workers/scripts/meep/deployments",
    "workers/scripts/meep/settings",
    "workers/scripts/meep/secrets",
    "d1/database/meep",
    "d1/database",
    "r2/buckets/meep-images",
    "r2/buckets",
  ];
  const answers: unknown[] = [];
  const look = async (ask: Ask) => {
    for (const path of paths) answers.push(await ask("GET", path));
  };
  await deploying(async (ask) => {
    await look(ask);
    await ask("POST", "d1/database", { name: "meep-work" });
    await ask("POST", "d1/database", { name: "meep" });
    await ask("POST", "r2/buckets", { name: "meep-images" });
    await ask("PUT", "workers/scripts/meep", worker({ bindings: [] }));
    // もう一度送っても、増えない
    await ask("PUT", "workers/scripts/meep", worker({ bindings: [] }));
  });
  expect(answers).toEqual([10090, 10007, 10007, 10007, 7404, [], 10006, { buckets: [] }]);
  answers.length = 0;
  await deploying(look);
  const meep = { uuid: "00000000-0000-4000-9000-000000000001", name: "meep" };
  expect(answers).toEqual([
    { default_environment: { script: expect.anything() } },
    { deployments: [expect.anything()] },
    { bindings: [] },
    [],
    meep,
    [{ uuid: "00000000-0000-4000-9000-000000000000", name: "meep-work" }, meep],
    { name: "meep-images" },
    { buckets: [{ name: "meep-images" }] },
  ]);
  expect(readAccount(folder)).toEqual({
    workers: ["meep"],
    databases: ["meep-work", "meep"],
    buckets: ["meep-images"],
    deployed: COMMIT,
    deployments: 2,
    lastDeployedFrom: "wrangler",
  });
});

it("出した版は、本番に出す呼び出しが届いたときだけ、取り出してあるコミットに変わる", async () => {
  const deployedAfter = async (method: string, path: string, body: unknown, status = 0) => {
    await deploying((ask) => ask(method, `workers/scripts/meep${path}`, body), status);
    return readAccount(folder).deployed;
  };
  // 問いに No と答えられた cf は、何も送らずに 0 で終わる
  await deploying(async () => {});
  expect(readAccount(folder).deployed).toBeNull();
  // 出した後で落ちても、出ている
  expect(await deployedAfter("PUT", "", worker({ bindings: [] }), 1)).toBe(COMMIT);
  checkOut("fedcba");
  expect(await deployedAfter("POST", "/versions", worker({ bindings: [] }))).toBe(COMMIT);
  expect(await deployedAfter("PATCH", "/script-settings", {})).toBe(COMMIT);
  expect(await deployedAfter("POST", "/deployments", {})).toBe("fedcba");
  checkOut("abcdef");
  expect(await deployedAfter("PUT", "", worker({ bindings: [] }))).toBe("abcdef");
});

it("Worker を最後に変えたものは、account.json に書いたとおりに答え、デプロイすると cf に戻る", async () => {
  const service = "workers/services/meep";
  const from = (lastDeployedFrom: string) => ({
    default_environment: {
      script: expect.objectContaining({ last_deployed_from: lastDeployedFrom }),
    },
  });
  writeAccount(folder, { ...readAccount(folder), workers: ["meep"], lastDeployedFrom: "api" });
  await deploying(async (ask) => {
    expect(await ask("GET", service)).toEqual(from("api"));
    await ask("POST", "workers/scripts/meep/deployments", {});
    expect(await ask("GET", service)).toEqual(from("wrangler"));
  });
});

function onlyFile(): FormData {
  const form = new FormData();
  form.set("a", new File(["123"], "a.txt"));
  return form;
}

it.each([
  ["JSON", { a: 1 }, '{"a":1}'],
  ["JSON でない文", new Blob(["a b"]), '{"text":"a b"}'],
  ["設定のないファイル", onlyFile(), '{"files":["a.txt (3 bytes)"]}'],
])(
  "知らないものを呼ばれたら(%s)、cf が成功で終わっても、それを知らせて 1 で終わる",
  async (_, body, text) => {
    expect(await deploying((ask) => ask("PUT", "workers/new-thing/meep", body))).toBe(1);
    const reason = expect.stringContaining("PUT workers/new-thing/meep");
    expect(console.error).toHaveBeenCalledWith(reason);
    expect(printed()).toContain(`PUT workers/new-thing/meep\n  ${text}\n`);
  },
);

it("cf が失敗したら、それまでに届いたものを出し、cf の番号で終わる", async () => {
  expect(await deploying((ask) => ask("POST", "d1/database", { name: "meep" }), 3)).toBe(3);
  expect(printed()).toContain('POST d1/database\n  {"name":"meep"}');
});

it("cf には、作り物の行き先とサインインを、本物があっても渡し、外につながせない", async () => {
  const runCf = vi.fn<RunCf>().mockResolvedValue(0);
  const real = { CLOUDFLARE_API_TOKEN: "real", CLOUDFLARE_ACCOUNT_ID: "real", NODE_OPTIONS: "" };
  await main([folder, "deploy", "--prebuilt"], { ...real, HOME: "/home" }, runCf);
  expect(runCf).toHaveBeenCalledExactlyOnceWith(["deploy", "--prebuilt"], {
    ...CF_ENV,
    HOME: "/home",
    CLOUDFLARE_API_BASE_URL: expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+$/),
    CLOUDFLARE_API_TOKEN: "made-up-token",
    CLOUDFLARE_ACCOUNT_ID: "made-up-account",
  });
});

it.each([[[]], [["folder"]]])(
  "引数が足りなければ(%j)、何も動かさずに使い方を出す",
  async (args) => {
    const runCf = vi.fn<RunCf>();
    expect(await main(args, {}, runCf)).toBe(WRONG_ARGS);
    expect(runCf).not.toHaveBeenCalled();
  },
);

// 写しに入った本物の cf の代わりに、短いコードを置いて、スクリプトを動かす
function runWith(code: string) {
  mkdirSync(join(folder, "node_modules/cf/bin"), { recursive: true });
  writeFileSync(join(folder, REAL_CF), code);
  const script = join(import.meta.dirname, "made-up-api.ts");
  return spawnSync(process.execPath, [script, folder, "deploy", "--tag", "a b"], {
    cwd: folder,
    encoding: "utf8",
  });
}

it("写しの cf に、渡された引数をそのまま渡す", () => {
  const code = `require("fs").writeFileSync("args.json", JSON.stringify(process.argv.slice(2)))`;
  expect(runWith(code).status).toBe(0);
  expect(JSON.parse(readFileSync(join(folder, "args.json"), "utf8"))).toEqual([
    "deploy",
    "--tag",
    "a b",
  ]);
});

it.each([
  ["cf が番号を返して落ちたら、その番号", "process.exit(3)", 3],
  ["外につなごうとして止められたら、1", "fetch('https://api.invalid/').catch(() => {})", 1],
])("%sで終わる", (_, code, status) => {
  expect(runWith(code).status).toBe(status);
});
