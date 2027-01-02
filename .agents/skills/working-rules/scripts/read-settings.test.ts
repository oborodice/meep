import { describe, expect, it } from "vitest";
import {
  checkSettings,
  listOfNames,
  oneName,
  readSettingsFile,
  SETTINGS_FILE,
} from "./read-settings.ts";
import { startIn } from "./test/project.ts";

describe("readSettingsFile", () => {
  const fileOf = (text: string) => {
    startIn({ [SETTINGS_FILE]: text });
    return readSettingsFile();
  };

  it("ファイルの全部を返し、ファイルがなければ、空を返す", () => {
    expect(fileOf('{ "any": [1] }')).toEqual({ any: [1] });
    startIn({});
    expect(readSettingsFile()).toEqual({});
  });

  it("JSON として読めなければ、ファイルの名前を言って投げる", () => {
    expect(() => fileOf('{ "requiredChecks": ["a",] }')).toThrow(`${SETTINGS_FILE} can't be read`);
  });

  it.each(["[]", "null", '"a"'])(
    "中身の全体がオブジェクトでなければ(%s)、形を言って投げる",
    (text) => {
      expect(() => fileOf(text)).toThrow("has to be a JSON object");
    },
  );
});

describe("checkSettings", () => {
  const FORMS = { names: listOfNames, name: oneName };

  it("形の合う値を、そのまま返す", () => {
    const values = { names: ["a", "b"], name: "a" };
    expect(checkSettings(values, FORMS)).toEqual(values);
    expect(checkSettings({ names: [] }, FORMS)).toEqual({ names: [] });
  });

  it.each(["a", [1], [""], {}, null])(
    "名前の並びでない値なら(%j)、どの値かと形を言って投げる",
    (names) => {
      expect(() => checkSettings({ names }, FORMS)).toThrow(
        `${SETTINGS_FILE}: names has to be a list of names`,
      );
    },
  );

  it.each([[[]], [""], [1]])("1つの名前でない値なら(%j)、形を言って投げる", (name) => {
    expect(() => checkSettings({ name }, FORMS)).toThrow("name has to be a name");
  });

  it("知らない名前なら、書き間違いを見逃さず、値のある所と、読める名前を言って投げる", () => {
    expect(() => checkSettings({ nam: "a" }, FORMS, "here")).toThrow(
      'here: no skill reads "nam" here. The values are: names, name',
    );
  });
});
