// npm run deploy: ビルドし、本番の D1 にマイグレーションを当てて、デプロイする。
// D1 がもうあれば、デプロイの前に当てる(足すだけなので、動いている版は困らず、新しい版は表がそろった状態で動き出す)。
// 初めてのデプロイでは D1 がまだないため、デプロイで作ってから当てる。cf の D1 のコマンドは、名前ではなく ID で指す
import { loadAppConfig } from "../vite/app-config.ts";
import { readArgs, showUsage } from "./args.ts";
import { printFailure } from "./failure.ts";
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

export function deploy(shell: Shell, name: string, secretsFile: string): void {
  // 足りないと分かるのが、ビルドとマイグレーションの後にならないように
  const secrets = readSecrets(secretsFile);
  const migrate = (id: string) => runOrThrow(shell, "cf", ["d1", "migrations", "apply", id]);
  // どのリリースを動かしているかを、後から Cloudflare で見分けるための印(リリースでなければ、近いタグとコミット)
  const release = shell.read("git", ["describe", "--tags", "--always"]);
  runOrThrow(shell, "npm", ["run", "build"]);
  const existing = findDatabaseId(shell, name);
  if (existing) migrate(existing);
  const options = ["--prebuilt", "--mode", "production", "--tag", release];
  withJsonFile(secrets, (path) =>
    runOrThrow(shell, "cf", ["deploy", ...options, "--secrets-file", path]),
  );
  if (existing) return;
  const created = findDatabaseId(shell, name);
  if (!created) throw new Error(`The D1 database "${name}" was not found after the deploy`);
  migrate(created);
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
