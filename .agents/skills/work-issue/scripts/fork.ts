// このリポジトリに push できない人が、ここへ PR を出すときの、ブランチを出す先。その人の clone でも origin はこのリポジトリで、
// 自分のフォークは fork という名前の remote にある(docs/CONTRIBUTING.md の「From a fork」)
import type { Shell } from "../../working-rules/scripts/shell.ts";

interface Fork {
  owner: string;
  // 持ち主の名前も入れた、リポジトリの名前(someone/meep)
  repository: string;
}

// fork という remote がなければ(メンテナーの clone と、自分のフォークの中だけで PR を出す人の clone)、undefined
export function findFork(shell: Shell): Fork | undefined {
  // 場所の形は https://…/someone/meep.git、git@…:someone/meep.git 等
  const remotes = shell.read("git", ["remote", "-v"]);
  const found = remotes.match(/^fork\t.*?([^/:\s]+)\/([^/\s]+?)(?:\.git)?\/? \(push\)$/m);
  if (!found) return undefined;
  const [, owner, name] = found;
  return { owner: owner!, repository: `${owner}/${name}` };
}

// 自分のブランチを出す先の remote
export const remoteFor = (fork: Fork | undefined): "fork" | "origin" => (fork ? "fork" : "origin");
