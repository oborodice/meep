import { expect, it } from "vitest";
import { SETTINGS_FILE } from "./read-settings.ts";
import { readSettings } from "./settings.ts";
import { startIn } from "./test/project.ts";

function settingsOf(values: object) {
  startIn({ [SETTINGS_FILE]: JSON.stringify(values) });
  return readSettings();
}

it("このスキルの名前のオブジェクトにある値と、一番上の、ほかのスキルも読む値を返し、あとは飛ばす", () => {
  const own = { features: ["src/lib"], buildOutput: "out" };
  const shared = { runtimes: ["src"], shared: "shared", servedFiles: "out/files" };
  const others = { requiredChecks: ["test"], "stack-other": { any: 1 } };
  expect(settingsOf({ ...others, ...shared, "stack-svelte-cloudflare": own })).toEqual({
    ...own,
    ...shared,
  });
});

it("ファイルか、このスキルのオブジェクトがなければ、空を返す", () => {
  startIn({});
  expect(readSettings()).toEqual({});
  expect(settingsOf({ requiredChecks: [] })).toEqual({});
});

it("このスキルの値がオブジェクトでなければ、形を言って投げる", () => {
  expect(() => settingsOf({ "stack-svelte-cloudflare": "src" })).toThrow(
    `"stack-svelte-cloudflare" in ${SETTINGS_FILE} has to be a JSON object`,
  );
});

it.each([
  [
    { "stack-svelte-cloudflare": { feature: ["src"] } },
    `"stack-svelte-cloudflare" in ${SETTINGS_FILE}: no skill reads "feature" here`,
  ],
  [{ "stack-svelte-cloudflare": { features: "src" } }, "features has to be a list of names"],
  [{ features: ["src"] }, 'features has to stand under "stack-svelte-cloudflare"'],
  [{ servedFiles: 1 }, "servedFiles has to be a name"],
])(
  "知らない名前や、形の違う値や、一番上に書いた値なら(%j)、わけを言って投げる",
  (values, reason) => {
    expect(() => settingsOf(values)).toThrow(reason);
  },
);
