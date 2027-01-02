// プロジェクトが、どのプロジェクトにも入れるスキルのために決めた値。何を読めるかは、working-rules の SKILL.md が並べる
import {
  checkSettings,
  isObject,
  listOfNames,
  oneName,
  readSettingsFile,
  type ValuesOf,
} from "./read-settings.ts";

const FORMS = {
  requiredChecks: listOfNames,
  runtimes: listOfNames,
  shared: oneName,
  apiDescription: oneName,
  migrations: oneName,
  keptNames: oneName,
  databaseVersion: oneName,
  servedFiles: oneName,
};

export type Settings = ValuesOf<typeof FORMS>;
export const SETTING_NAMES: readonly string[] = Object.keys(FORMS);

// 知らない名前のオブジェクトは、ほかのスキルの値なので、そのスキルに任せる
export function readSettings(): Settings {
  const own = Object.entries(readSettingsFile()).filter(
    ([name, value]) => SETTING_NAMES.includes(name) || !isObject(value),
  );
  return checkSettings(Object.fromEntries(own), FORMS);
}
