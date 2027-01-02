// プロジェクトがスキルのために決めた短い値のファイルの読み方と、値の形。どの値があるかは、使う側(settings.ts)が並べる
// 入れた先のプロジェクトに同じものがあっても、スキルだけで動くように、ここにも持つ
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

export const listOfNames: Form<string[]> = {
  fits: (value): value is string[] => Array.isArray(value) && value.every(isName),
  words: 'a list of names, such as ["build", "test"]',
};

export const oneName: Form<string> = { fits: isName, words: 'a name, such as "shared"' };

type Forms = Record<string, typeof listOfNames | typeof oneName>;
// 書いていない値は、ない。使うスクリプトが、どうするかを決める
export type ValuesOf<F extends Forms> = {
  [Name in keyof F]?: F[Name] extends Form<infer Value> ? Value : never;
};

export const isObject = (value: unknown): value is object =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// ファイルの全部。ファイルがなければ、空
export function readSettingsFile(): Record<string, unknown> {
  let text: string;
  try {
    text = readFileSync(inProject(SETTINGS_FILE), "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return {};
    throw error;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`${SETTINGS_FILE} can't be read: ${failureText(error)}`);
  }
  if (isObject(parsed)) return { ...parsed };
  throw new Error(`${SETTINGS_FILE} has to be a JSON object, such as { "requiredChecks": [] }`);
}

// 形の違う値や、forms にない名前(書き間違い)は、ないものとせずに投げる。where は、values のある所
export function checkSettings<F extends Forms>(
  values: object,
  forms: F,
  where = SETTINGS_FILE,
): ValuesOf<F> {
  for (const [name, value] of Object.entries(values)) {
    if (!Object.hasOwn(forms, name)) {
      const names = Object.keys(forms).join(", ");
      throw new Error(`${where}: no skill reads "${name}" here. The values are: ${names}`);
    }
    if (!forms[name].fits(value)) {
      throw new Error(`${where}: ${name} has to be ${forms[name].words}`);
    }
  }
  return values;
}
