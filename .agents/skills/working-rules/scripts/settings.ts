// プロジェクトがスキルのために決めた短い値を、動かしたプロジェクトの1つのファイルから読む。何を読めるかは、working-rules の SKILL.md が並べる
import { readFileSync } from "node:fs";
import { failureText } from "./failure.ts";
import { inProject } from "./project.ts";

export const SETTINGS_FILE = ".agents/project/settings.json";

// 値の形と、違ったときに言う言葉
interface Form<T> {
  fits(value: unknown): value is T;
  words: string;
}

const isName = (value: unknown): value is string => typeof value === "string" && value !== "";

const listOfNames: Form<string[]> = {
  fits: (value): value is string[] => Array.isArray(value) && value.every(isName),
  words: 'a list of names, such as ["build", "test"]',
};

const oneName: Form<string> = { fits: isName, words: 'a name, such as "shared"' };

const FORMS = {
  requiredChecks: listOfNames,
  runtimes: listOfNames,
  shared: oneName,
  features: listOfNames,
  lintWithin: listOfNames,
  apiDescription: oneName,
  migrations: oneName,
  keptNames: oneName,
  databaseVersion: oneName,
  guardSwitches: listOfNames,
  ciWorkflow: oneName,
  buildOutput: oneName,
  servedFiles: oneName,
  codeFolders: listOfNames,
  oldestBrowsers: oneName,
};

type Forms = typeof FORMS;
// 書いていない値は、ない。使うスクリプトが、どうするかを決める
export type Settings = {
  [Name in keyof Forms]?: Forms[Name] extends Form<infer Value> ? Value : never;
};

export const SETTING_NAMES: readonly string[] = Object.keys(FORMS);

function parseSettings(text: string): object {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`${SETTINGS_FILE} can't be read: ${failureText(error)}`);
  }
  if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) return parsed;
  throw new Error(`${SETTINGS_FILE} has to be a JSON object, such as { "requiredChecks": [] }`);
}

// ファイルがなければ、空。形の違う値や、知らない名前(書き間違い)は、ないものとせずに投げる
export function readSettings(): Settings {
  let text: string;
  try {
    text = readFileSync(inProject(SETTINGS_FILE), "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return {};
    throw error;
  }
  const settings = parseSettings(text);
  const forms = new Map<string, Form<unknown>>(Object.entries(FORMS));
  for (const [name, value] of Object.entries(settings)) {
    const form = forms.get(name);
    if (!form)
      throw new Error(
        `${SETTINGS_FILE}: no skill reads "${name}". The values are: ${SETTING_NAMES.join(", ")}`,
      );
    if (!form.fits(value)) throw new Error(`${SETTINGS_FILE}: ${name} has to be ${form.words}`);
  }
  return settings;
}
