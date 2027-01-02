import { describe, expect, it } from "vitest";
import { lengthLabel, spokenLengthLabel } from "./length-label";

describe("lengthLabel", () => {
  it("今の文字数と上限を、桁区切りを付けて出す", () => {
    expect(lengthLabel("a".repeat(123_456), 100_000)).toBe("123,456 / 100,000文字");
  });

  it("文字数は isOverLimit と同じく JS の length で数える(絵文字は2文字)", () => {
    expect(lengthLabel("😀".repeat(60_000), 100_000)).toBe("120,000 / 100,000文字");
  });
});

describe("spokenLengthLabel", () => {
  it("今の文字数と上限を、「/」を使わずに、桁区切りを付けて出す", () => {
    expect(spokenLengthLabel("a".repeat(123_456), 100_000)).toBe("123,456文字、上限100,000文字");
  });

  it("文字数は、画面に出すもの(lengthLabel)と同じ数え方にする(絵文字は2文字)", () => {
    expect(spokenLengthLabel("😀".repeat(60_000), 100_000)).toBe("120,000文字、上限100,000文字");
  });
});
