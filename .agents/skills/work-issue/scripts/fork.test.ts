import { expect, it } from "vitest";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { findFork, remoteFor } from "./fork.ts";

const ORIGIN = "https://github.com/owner/repo.git";
// git remote -v の形で、名前と、push する場所の組を並べる。取り寄せる場所は、どれも別のところ
const remotes = (...list: [name: string, url: string][]) =>
  fakeShell([], {
    "git remote -v": list
      .flatMap(([name, url]) => [
        `${name}\thttps://github.com/mirror/copy.git (fetch)`,
        `${name}\t${url} (push)`,
      ])
      .join("\n"),
  });

it.each([
  "https://github.com/someone/meep.git",
  "https://github.com/someone/meep",
  "https://github.com/someone/meep/",
  "git@github.com:someone/meep.git",
  "ssh://git@github.com/someone/meep.git",
])("fork という remote が %s なら、その持ち主と名前を返し、そこへ出す", (url) => {
  const fork = findFork(remotes(["fork", url], ["origin", ORIGIN]));
  expect(fork).toEqual({ owner: "someone", repository: "someone/meep" });
  expect(remoteFor(fork)).toBe("fork");
});

it("fork という remote がなければ、似た名前のものがあっても、origin へ出す", () => {
  const other = "https://github.com/someone/meep.git";
  const fork = findFork(remotes(["forked", other], ["my-fork", other], ["origin", ORIGIN]));
  expect(fork).toBeUndefined();
  expect(remoteFor(fork)).toBe("origin");
});
