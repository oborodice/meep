// プロジェクトが、このスキルのために決めた値。ほかのスキルも読むもの(SHARED)は一番上に、あとは、このスキルの名前のオブジェクトにある
import {
  checkSettings,
  isObject,
  listOfNames,
  oneName,
  readSettingsFile,
  SETTINGS_FILE,
  type ValuesOf,
} from "../../working-rules/scripts/read-settings.ts";

const SKILL = "stack-svelte-cloudflare";
// 足りない値や、形の違う値を書く所
export const OWN_SETTINGS = `"${SKILL}" in ${SETTINGS_FILE}`;

const FORMS = {
  features: listOfNames,
  lintWithin: listOfNames,
  guardSwitches: listOfNames,
  ciWorkflow: oneName,
  buildOutput: oneName,
  codeFolders: listOfNames,
  oldestBrowsers: oneName,
};
const SHARED = { runtimes: listOfNames, shared: oneName, servedFiles: oneName };

export type Settings = ValuesOf<typeof FORMS & typeof SHARED>;
export const SETTING_NAMES: readonly string[] = Object.keys(FORMS);

export function readSettings(): Settings {
  const { [SKILL]: own = {}, ...others } = readSettingsFile();
  const misplaced = SETTING_NAMES.find((name) => Object.hasOwn(others, name));
  if (misplaced !== undefined) {
    throw new Error(`${SETTINGS_FILE}: ${misplaced} has to stand under "${SKILL}"`);
  }
  const shared = Object.entries(others).filter(([name]) => Object.hasOwn(SHARED, name));
  if (!isObject(own)) {
    throw new Error(`${OWN_SETTINGS} has to be a JSON object, such as { "features": ["src"] }`);
  }
  return {
    ...checkSettings(Object.fromEntries(shared), SHARED),
    ...checkSettings(own, FORMS, OWN_SETTINGS),
  };
}
