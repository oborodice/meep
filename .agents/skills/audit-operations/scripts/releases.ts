// リリースごとに、公開のされ方と、更新する人の手元で変わるものを並べる
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { failureText, printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";

const USAGE = `usage: node <skills>/audit-operations/scripts/releases.ts
Prints, for each release tag and the last commit, what a self-hoster meets: the versions, the secrets
and the settings, as far as they differ from the release before, and how the release is published.`;

const LAST_COMMIT = "HEAD";

// 1つの版から読むもの。名前と、どのファイルのどこに書いてあるか(同じ形が並ぶなら、全部)
const FACTS: [label: string, file: string, pattern: RegExp][] = [
  ["version in package.json", "package.json", /^ {2}"version": "([^"]+)"/gm],
  ["version in package-lock.json", "package-lock.json", /^ {2}"version": "([^"]+)"/gm],
  ["INSTALL.md checks out", "docs/INSTALL.md", /git checkout (\S+)/g],
  ["Node.js", "mise.toml", /^node = "([^"]+)"/gm],
  ["cf", "package.json", /^ {4}"cf": "([^"]+)"/gm],
  ["compatibility date", "cloudflare.config.ts", /compatibilityDate: "([^"]+)"/g],
  ["secrets", ".dev.vars.example", /^(\w+)=/gm],
  ["settings", "app.config.ts", /^ {2}(\w+): "/gm],
];

function factsOf(shell: Shell, ref: string): Map<string, string> {
  return new Map(
    FACTS.map(([label, file, pattern]) => {
      const text = shell.read("git", ["show", `${ref}:${file}`]);
      // 見つからなければ、書き方が変わっている。黙って「同じ」にしない
      return [
        label,
        [...text.matchAll(pattern)].map(([, value]) => value).join(", ") || "NOT FOUND",
      ];
    }),
  );
}

interface Release {
  tag_name: string;
  draft: boolean;
  prerelease: boolean;
  published_at: string | null;
  body: string | null;
}

function publishedAs(release: Release | undefined): string {
  if (!release) return "no release on GitHub";
  if (release.draft) return "a draft on GitHub";
  const kind = release.prerelease ? "published as a prerelease" : "published";
  // 自動で作った部分(見出し・PR の一覧・差分へのリンク)のほかに、人が書いた行
  const written = (release.body ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !/^(\* |#|\*\*Full Changelog\*\*|<!--)/.test(line));
  return `${kind} ${release.published_at?.slice(0, 10)}; written by hand in its notes: ${written.join(" / ") || "nothing"}`;
}

// タグごとの、GitHub での公開のされ方を返す関数。GitHub を読めなければ、どのタグにもその理由を返す
function readPublished(shell: Shell): (tag: string) => string {
  try {
    const releases: Release[] = JSON.parse(
      shell.read("gh", ["api", "repos/{owner}/{repo}/releases?per_page=100"]),
    );
    return (tag) => publishedAs(releases.find(({ tag_name }) => tag_name === tag));
  } catch (error) {
    const reason = failureText(error).trimEnd().split("\n").at(-1);
    return () => `can't be read: ${reason}`;
  }
}

function printReleases(shell: Shell): void {
  const tags = shell
    .read("git", ["tag", "--list", "v*", "--sort", "v:refname"])
    .split("\n")
    .filter(Boolean);
  if (tags.length === 0) throw new Error("No release tags here: fetch them with git fetch --tags");
  const published = readPublished(shell);
  let before = new Map<string, string>();
  for (const ref of [...tags, LAST_COMMIT]) {
    console.log(ref === LAST_COMMIT ? "The last commit" : ref);
    if (ref !== LAST_COMMIT) {
      const onMain = shell.succeeds("git", ["merge-base", "--is-ancestor", ref, "origin/main"]);
      console.log(`  on main: ${onMain ? "yes" : "NO"}`);
      console.log(`  GitHub: ${published(ref)}`);
    }
    const facts = factsOf(shell, ref);
    for (const [label, value] of facts) {
      const old = before.get(label);
      if (old !== value)
        console.log(`  ${label}: ${old === undefined ? value : `${old} -> ${value}`}`);
    }
    before = facts;
  }
}

export function main(args: string[], shell: Shell): number {
  const parsed = readArgs({}, ({ positionals }) => positionals.length === 0, args);
  if ("help" in parsed) return showUsage(USAGE, parsed);
  try {
    printReleases(shell);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
