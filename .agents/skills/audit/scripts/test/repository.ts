import { fakeShell } from "../../../../../scripts/test/fake-shell.ts";

// ファイルの道のりと中身から、偽のリポジトリ(git が知っているファイルの一覧と、その読み方)を作る。
// outputs は、ほかのコマンドの出力
export function repository(files: Record<string, string>, outputs: Record<string, string> = {}) {
  const code = Object.keys(files).filter((path) => /\.(ts|svelte)$/.test(path));
  return {
    shell: fakeShell([], { "git ls-files": code.join("\n"), ...outputs }),
    readFile: (path: string) => {
      const text = files[path];
      if (text === undefined) throw new Error(`no such file: ${path}`);
      return text;
    },
  };
}
