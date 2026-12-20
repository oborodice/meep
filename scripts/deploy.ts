// npm run deploy: ビルドし、本番の D1 にマイグレーションを当てて、デプロイする。
// D1 がもうあれば、デプロイの前に当てる(足すだけなので、動いている版は困らず、新しい版は表がそろった状態で動き出す)。
// 初めてのデプロイでは D1 がまだないため、デプロイで作ってから当てる。cf の D1 のコマンドは、名前ではなく ID で指す
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadAppConfig } from "../vite/app-config.ts";

export interface Shell {
  // 出力を受け取る
  read(command: string, args: string[]): string;
  // 出力を画面に出したまま動かす(マイグレーションの確かめに、その場で答えられるように)
  run(command: string, args: string[]): void;
}

function findDatabaseId(shell: Shell, name: string): string | undefined {
  const found: { uuid: string; name: string }[] = JSON.parse(
    shell.read("cf", ["d1", "list", "--name", name, "--quiet"]),
  );
  // --name は名前の一部でも当たるため(meep で meep-work も)、同じ名前のものを選ぶ
  return found.find((database) => database.name === name)?.uuid;
}

export function deploy(shell: Shell, name: string): void {
  const migrate = (id: string) => shell.run("cf", ["d1", "migrations", "apply", id]);
  shell.run("npm", ["run", "build"]);
  const existing = findDatabaseId(shell, name);
  if (existing) migrate(existing);
  shell.run("cf", [
    "deploy",
    "--prebuilt",
    "--mode",
    "production",
    "--secrets-file",
    ".dev.vars.production",
  ]);
  if (existing) return;
  const created = findDatabaseId(shell, name);
  if (!created) throw new Error(`The D1 database "${name}" was not found after the deploy`);
  migrate(created);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { resourceName } = await loadAppConfig();
  deploy(
    {
      read: (command, args) =>
        execFileSync(command, args, { encoding: "utf8", stdio: ["inherit", "pipe", "inherit"] }),
      run: (command, args) => execFileSync(command, args, { stdio: "inherit" }),
    },
    resourceName,
  );
}
