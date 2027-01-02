// プロジェクトのアプリの使い方を書いた、プロジェクトのファイル(.agents/project/ の下)を読み込む
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { failureText } from "../../../working-rules/scripts/failure.ts";
import { inProject } from "../../../working-rules/scripts/project.ts";

// どのファイルの形を言う文も、これで終わる
export const FORM_END = `It imports nothing of the skills, which may lie elsewhere. Where the project's package.json says
"commonjs", it needs a package.json with { "type": "module" } beside it.`;

// path は、プロジェクトの一番上から。form は、ファイルがどんな形かを言う文、names は、必ず外に出しているもの
export async function readProjectFile<T>(
  path: string,
  form: string,
  names: readonly (keyof T & string)[],
): Promise<T> {
  const file = inProject(path);
  if (!existsSync(file)) throw new Error(`The project lacks ${path}.\n${form}`);
  let exported: object;
  try {
    exported = await import(pathToFileURL(file).href);
  } catch (error) {
    throw new Error(`${path} can't be loaded: ${failureText(error)}\n${FORM_END}`, {
      cause: error,
    });
  }
  const missing = names.filter((name) => !(name in exported));
  if (missing.length > 0) throw new Error(`${path} doesn't export ${missing.join(", ")}.\n${form}`);
  return exported as T;
}
