import { expect, it } from "vitest";
import { checkNodeVersion } from "./node-version.ts";

const MISE_TOML = '[tools]\nactionlint = "1.7.12"\n# node = "24.0.0"\nnode = "26.14.0"\n';

it("mise.toml の指す版なら、止めない", () => {
  expect(() => checkNodeVersion(MISE_TOML, "26.14.0")).not.toThrow();
});

it.each(["22.14.0", "26.13.0", "26.14.1"])("違う版(%s)なら、両方の版を伝えて止める", (running) => {
  expect(() => checkNodeVersion(MISE_TOML, running)).toThrow(
    `mise.toml pins Node.js 26.14.0, but the tests run on ${running}`,
  );
});

it("mise.toml から版を読めなければ、そう伝えて止める", () => {
  expect(() => checkNodeVersion('[tools]\nactionlint = "1.7.12"\n', "26.14.0")).toThrow(
    "mise.toml has no line like node",
  );
});
