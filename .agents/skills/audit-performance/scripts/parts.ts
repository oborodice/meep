// ブラウザに届く JS のそれぞれに、どのパッケージ・フォルダのコードが、どれだけ入っているかを出す
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { SourceMap } from "node:module";
import { join } from "node:path";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { commandOf } from "../../working-rules/scripts/project.ts";
import { SETTINGS_FILE } from "../../working-rules/scripts/read-settings.ts";
import { readSettings } from "../../audit/scripts/stack-settings.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { table } from "./table.ts";

const USAGE = `usage: node <skills>/audit-performance/scripts/parts.ts
Builds this checkout with Vite and source maps, in place of the build that is there, and prints for each JS file that
browsers download how much of it, in characters of the minified code, comes from each package and folder.`;

// これより小さい割合のものは、まとめて1行にする
const SMALL = 0.01;

// パッケージの名前か、このリポジトリのフォルダ。別のパッケージの中に入ったものは、内側の名前
export function partOf(source: string): string {
  const inPackage = /.*node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(source)?.[1];
  if (inPackage) return inPackage;
  // 道具が足したものの名前は、\0 で始まるか、フォルダのない名前。出力からの道のりは、../ で始まる
  const folder = /^(?:\.\.?\/)*([^\0]+)\/[^/]+$/.exec(source)?.[1];
  return folder ? `${folder}/` : "(other)";
}

// 出力の1文字ずつを、元のファイルにさかのぼって数える。どこから来たか分からないもの(部品の HTML や、ビルドの道具が足したもの)は (other)
export function sizesOf(code: string, map: SourceMap): Map<string, number> {
  const sizes = new Map<string, number>();
  code.split("\n").forEach((text, line) => {
    for (let column = 0; column < text.length; column++) {
      const entry = map.findEntry(line, column);
      const source = "originalSource" in entry ? entry.originalSource : undefined;
      const part = source ? partOf(source) : "(other)";
      sizes.set(part, (sizes.get(part) ?? 0) + 1);
    }
  });
  return sizes;
}

function report(output: string): string {
  const files = readdirSync(output, { recursive: true, encoding: "utf8" })
    .filter((path) => path.endsWith(".js"))
    .toSorted();
  if (files.length === 0) throw new Error(`No JS in ${output}`);
  return files
    .map((path) => {
      const code = readFileSync(join(output, path), "utf8");
      const mapPath = join(output, `${path}.map`);
      // ビルドの道具が作った小さなファイルと、public/ から写したものには、ソースマップがない
      if (!existsSync(mapPath)) return table([[path, String(code.length), "no source map"]]);
      const map = new SourceMap(JSON.parse(readFileSync(mapPath, "utf8")));
      const sizes = [...sizesOf(code, map)].toSorted(([, a], [, b]) => b - a);
      const isSmall = ([, size]: [string, number]) => size < code.length * SMALL;
      const small = sizes.filter(isSmall);
      const rest = small.reduce((sum, [, size]) => sum + size, 0);
      const row = (name: string, size: number) => [
        `  ${name}`,
        String(size),
        `${Math.round((size / code.length) * 100)}%`,
      ];
      return table([
        [path, String(code.length), ""],
        ...sizes.filter((size) => !isSmall(size)).map(([name, size]) => row(name, size)),
        ...(small.length > 0 ? [row(`${small.length} smaller`, rest)] : []),
      ]);
    })
    .join("\n\n");
}

export function main(args: string[], shell: Shell, settings = readSettings): number {
  const parsed = readArgs({}, ({ positionals }) => positionals.length === 0, args);
  if ("help" in parsed) return showUsage(USAGE, parsed);
  try {
    const { servedFiles } = settings();
    if (servedFiles === undefined)
      throw new Error(
        `${SETTINGS_FILE} names no servedFiles, the folder of the build that is served`,
      );
    shell.read(commandOf("vite"), ["build", "--sourcemap"]);
    console.log(report(servedFiles));
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
