import { fakeShell } from "../../../working-rules/scripts/test/fake-shell.ts";

// ファイルの道のりと中身から、偽のリポジトリ(git が知っているファイルの一覧と、その読み方)を作る。
// outputs は、ほかのコマンドの出力、fails は、失敗するコマンド
export function repository(
  files: Record<string, string>,
  outputs: Record<string, string> = {},
  fails: string[] = [],
) {
  const code = Object.keys(files).filter((path) => /\.([jt]sx?|svelte)$/.test(path));
  return {
    shell: fakeShell(fails, { "git ls-files": code.join("\n"), ...outputs }),
    readFile: (path: string) => {
      const text = files[path];
      if (text === undefined)
        throw Object.assign(new Error(`no such file: ${path}`), { code: "ENOENT" });
      return text;
    },
  };
}
