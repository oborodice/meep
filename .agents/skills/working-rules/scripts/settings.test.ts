import { expect, it } from "vitest";
import { SETTINGS_FILE } from "./read-settings.ts";
import { readSettings } from "./settings.ts";
import { startIn } from "./test/project.ts";

function settingsOf(values: object) {
  startIn({ [SETTINGS_FILE]: JSON.stringify(values) });
  return readSettings();
}

it("書いてある値を返し、書いていない値は持たない", () => {
  const values = { requiredChecks: ["build", "e2e"], keptNames: "app" };
  expect(settingsOf(values)).toEqual(values);
  expect(settingsOf({})).toEqual({});
});

it.each([
  [{ requiredChecks: {} }, "requiredChecks has to be a list of names"],
  [{ keptNames: 1 }, "keptNames has to be a name"],
  [{ requiredCheck: [] }, 'no skill reads "requiredCheck" here. The values are: requiredChecks'],
])("形の違う値や、知らない名前なら(%j)、わけを言って投げる", (values, reason) => {
  expect(() => settingsOf(values)).toThrow(reason);
});

it("知らない名前のオブジェクトは、ほかのスキルの値なので、飛ばす", () => {
  expect(settingsOf({ keptNames: "app", "stack-a": { any: 1 } })).toEqual({ keptNames: "app" });
});
