import { expect, it } from "vitest";
import { isPassphraseTooLong } from "./passphrase";

it.each([
  ["1001文字は、長すぎる", "a".repeat(1001), true],
  ["「😀」は1文字と数え、1000文字は、長すぎない", "😀".repeat(1000), false],
])("%s", (_, passphrase, tooLong) => {
  expect(isPassphraseTooLong(passphrase)).toBe(tooLong);
});
