import { expect, it } from "vitest";
import { readSettings, SETTINGS_FILE } from "./settings.ts";
import { startIn } from "./test/project.ts";

function settingsOf(text: string) {
  startIn({ [SETTINGS_FILE]: text });
  return readSettings();
}

it("書いてある値を返し、書いていない値は持たない", () => {
  expect(settingsOf('{ "requiredChecks": ["build", "e2e"] }')).toEqual({
    requiredChecks: ["build", "e2e"],
  });
  expect(settingsOf('{ "requiredChecks": [] }')).toEqual({ requiredChecks: [] });
  expect(settingsOf("{}")).toEqual({});
});

it("ファイルがなければ、空を返す", () => {
  startIn({});
  expect(readSettings()).toEqual({});
});

it("JSON として読めなければ、ファイルの名前を言って投げる", () => {
  expect(() => settingsOf('{ "requiredChecks": ["a",] }')).toThrow(
    `${SETTINGS_FILE} can't be read`,
  );
});

it.each(["[]", "null", '"a"'])(
  "中身の全体がオブジェクトでなければ(%s)、形を言って投げる",
  (text) => {
    expect(() => settingsOf(text)).toThrow("has to be a JSON object");
  },
);

it.each(['"a"', "[1]", '[""]', "{}", "null"])(
  "名前の並びでない値なら(%s)、どの値かと形を言って投げる",
  (value) => {
    expect(() => settingsOf(`{ "requiredChecks": ${value} }`)).toThrow(
      `${SETTINGS_FILE}: requiredChecks has to be a list of names`,
    );
  },
);

it.each(["[]", '""', "1"])("1つの名前でない値なら(%s)、形を言って投げる", (value) => {
  expect(settingsOf('{ "shared": "common" }')).toEqual({ shared: "common" });
  expect(() => settingsOf(`{ "shared": ${value} }`)).toThrow("shared has to be a name");
});

it("知らない名前なら、書き間違いを見逃さず、読める名前を言って投げる", () => {
  expect(() => settingsOf('{ "requiredCheck": [] }')).toThrow(
    /no skill reads "requiredCheck"\. The values are: requiredChecks/,
  );
});
