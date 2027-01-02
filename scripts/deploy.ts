// npm run deploy: ビルドし、本番の D1 にマイグレーションを当てて、デプロイする。
// D1 がもうあれば、デプロイの前に当てる(足すだけなので、動いている版は困らず、新しい版は表がそろった状態で動き出す)。
// 初めてのデプロイでは D1 がまだないため、デプロイで作ってから当てる。cf の D1 のコマンドは、名前ではなく ID で指す
import { loadAppConfig } from "../vite/app-config.ts";
import { readArgs, showUsage } from "./args.ts";
import { failureText, printFailure } from "./failure.ts";
import { readSecrets, withJsonFile } from "./secrets-file.ts";
import { realShell, runOrThrow, type Shell } from "./shell.ts";

const USAGE = "usage: npm run deploy";

function findDatabaseId(shell: Shell, name: string): string | undefined {
  const found: { uuid: string; name: string }[] = JSON.parse(
    shell.read("cf", ["d1", "list", "--name", name, "--quiet"]),
  );
  // --name は名前の一部でも当たるため(meep で meep-work も)、同じ名前のものを選ぶ
  return found.find((database) => database.name === name)?.uuid;
}

// 今動いているデプロイの ID。同じリリースをデプロイし直しても変わる。Worker がまだなければ、ない
function liveDeployment(shell: Shell, name: string): string | undefined {
  let listed: string;
  try {
    listed = shell.read("cf", ["workers", "deployments", "list", "--worker", name, "--quiet"]);
  } catch (error) {
    // 「その Worker はない」の番号。cf も、自分で調べるときに、この2つで見分ける(1.2.0)。
    // ほかの失敗まで「ない」とすると、cf deploy が何も送らなくても、変わったように見える
    if (/"code":\s*(10007|10090)\b/.test(failureText(error))) return undefined;
    throw error;
  }
  const { deployments }: { deployments: { id: string }[] } = JSON.parse(listed);
  return deployments[0]?.id;
}

// cf は、問いに No と答えられると、何も当てずに、うまくいったものとして終わる。まだ当たっていないものを聞いて確かめる
function migrate(shell: Shell, id: string): void {
  runOrThrow(shell, "cf", ["d1", "migrations", "apply", id]);
  // --quiet を付けると、一覧も出ない
  const missing: { Name: string }[] = JSON.parse(
    shell.read("cf", ["d1", "migrations", "list", id]),
  );
  if (missing.length === 0) return;
  throw new Error(
    `These migrations were not applied, and Meep needs them: ${missing.map(({ Name }) => Name).join(", ")}
Run "npm run deploy" again, and answer Yes when it asks to apply them.`,
  );
}

// cf deploy も、問い(Worker がダッシュボード等で変えられていたとき)に No と答えられると、何も送らずに、うまくいったものとして終わる
function deployWorker(
  shell: Shell,
  name: string,
  release: string,
  secrets: Record<string, string>,
): void {
  const before = liveDeployment(shell, name);
  const options = ["--prebuilt", "--mode", "production", "--tag", release];
  withJsonFile(secrets, (path) =>
    runOrThrow(shell, "cf", ["deploy", ...options, "--secrets-file", path]),
  );
  if (liveDeployment(shell, name) !== before) return;
  throw new Error(
    `"cf deploy" uploaded nothing: the Worker "${name}" still runs what it ran before.
If it is your Meep, run "npm run deploy" again, and answer Yes when it asks to continue.
If it is something else, choose another resourceName in app.config.local.ts first.`,
  );
}

export function deploy(shell: Shell, name: string, secretsFile: string): void {
  // 足りないと分かるのが、ビルドとマイグレーションの後にならないように
  const secrets = readSecrets(secretsFile);
  // どのリリースを動かしているかを、後から Cloudflare で見分けるための印(リリースでなければ、近いタグとコミット)
  const release = shell.read("git", ["describe", "--tags", "--always"]);
  runOrThrow(shell, "npm", ["run", "build"]);
  const existing = findDatabaseId(shell, name);
  if (existing) migrate(shell, existing);
  deployWorker(shell, name, release, secrets);
  if (existing) return;
  const created = findDatabaseId(shell, name);
  if (!created)
    throw new Error(
      `The D1 database "${name}" was not found after the deploy.\nRun "npm run deploy" again.`,
    );
  migrate(shell, created);
}

// loadName は、D1 の名前(アプリの設定の resourceName)を読む。secretsFile はテストで替える。終わりの番号を返す
export async function main(
  args: string[],
  shell: Shell,
  loadName: () => Promise<string>,
  secretsFile = ".dev.vars.production",
): Promise<number> {
  const read = readArgs({}, (parsed) => parsed.positionals.length === 0, args);
  if ("help" in read) return showUsage(USAGE, read);
  try {
    deploy(shell, await loadName(), secretsFile);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) {
  process.exitCode = await main(
    process.argv.slice(2),
    realShell,
    async () => (await loadAppConfig()).resourceName,
  );
}
