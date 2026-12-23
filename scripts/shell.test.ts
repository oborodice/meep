import { expect, it } from "vitest";
import { runOrThrow } from "./shell.ts";
import { fakeShell } from "./test/fake-shell.ts";

it("runOrThrow は、成功すれば何も投げず、失敗すれば、動かしたコマンドを挙げて投げる", () => {
  const shell = fakeShell(["npm ci"]);
  expect(() => runOrThrow(shell, "npm", ["ci"])).toThrow("Failed: npm ci");
  expect(() => runOrThrow(shell, "npm", ["ci"])).not.toThrow();
});
