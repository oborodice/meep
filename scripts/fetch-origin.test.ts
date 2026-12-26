import { expect, it } from "vitest";
import { fetchOrigin } from "./fetch-origin.ts";
import { fakeShell } from "./test/fake-shell.ts";

const FETCH = "git fetch -q origin main pull/12/head";
const refs = ["main", "pull/12/head"];

it("渡した ref を取り寄せる。できれば、1度だけ", () => {
  const shell = fakeShell([]);
  fetchOrigin(shell, refs);
  expect(shell.ran).toEqual([FETCH]);
});

it("ref を渡さなければ、origin の全部を取り寄せる", () => {
  const shell = fakeShell([]);
  fetchOrigin(shell);
  expect(shell.ran).toEqual(["git fetch -q origin"]);
});

it("ほかの取り寄せと重なって失敗しても、もう1度、同じものを取り寄せる", () => {
  const shell = fakeShell([FETCH]);
  fetchOrigin(shell, refs);
  expect(shell.ran).toEqual([FETCH, FETCH]);
});

it("2度とも取り寄せられなければ、git の言葉のまま止める", () => {
  const shell = fakeShell([FETCH, FETCH]);
  expect(() => fetchOrigin(shell, refs)).toThrow(`failed: ${FETCH}`);
  expect(shell.ran).toEqual([FETCH, FETCH]);
});

it("途中で止められれば(Ctrl-C)、もう1度は取り寄せずに止める", () => {
  const shell = fakeShell([]);
  const stopped = { ...shell, attempt: () => ({ succeeded: false, output: "", stopped: true }) };
  expect(() => fetchOrigin(stopped, refs)).toThrow("stopped while fetching");
  expect(shell.ran).toEqual([]);
});
