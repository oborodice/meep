// squash.ts と publish.ts が、載せ直した後のコードを、プロジェクトのコマンドで確かめる部品。
// どのコマンドかは、動かす人が引数で渡す: 決まった名前を探すと、その名前を使わないプロジェクトで、何も確かめないまま通る
import type { Shell } from "../../working-rules/scripts/shell.ts";

export const CHECK_OPTIONS = {
  check: { type: "string", multiple: true },
  "nothing-to-check": { type: "boolean" },
} as const;

export const CHECK_ARGS = `(--check "<command>"… | --nothing-to-check)`;
export const CHECK_USAGE = `--check gives a command of the project that has to pass, once for each: its type check, lint and
format check. "The project's commands" in <skills>/working-rules/SKILL.md says where they stand.
--nothing-to-check is only for a project that has none of these.
Without either, with both, or with an empty command, the script stops here: nothing was changed or checked.`;

interface Given {
  check?: string[];
  "nothing-to-check"?: boolean;
}

// 何で確かめるかが、渡されているか。忘れたことが、確かめて通ったことに見えないよう、どちらもなければ合わない。
// 空のコマンドも、何も確かめずに通るので、同じに扱う
export function saysChecks({ check = [], "nothing-to-check": none = false }: Given): boolean {
  const fits = none ? check.length === 0 : check.length > 0;
  return fits && check.every((command) => command.trim() !== "");
}

// rebase はコミットのときのフックを通らないため、確かめ直す。全部通れば true。最初に落ちた確かめで止める。
// 一番上で動かす: 今のフォルダだけを見るコマンドが、下のフォルダで始めても、残りを見ずに通らないように
export function passesChecks(shell: Shell, commands: string[]): boolean {
  if (commands.length === 0) {
    console.error("nothing was checked: --nothing-to-check says that the project has no checks");
  }
  const top = shell.read("git", ["rev-parse", "--show-toplevel"]);
  const failed = commands.find((command) => !shell.run("sh", ["-c", command], top));
  if (failed === undefined) return true;
  // 何も出さずに落ちるコマンドもある
  console.error(`this check failed: ${failed}`);
  return false;
}
