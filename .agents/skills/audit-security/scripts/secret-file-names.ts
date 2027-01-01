// 公開してある履歴に、秘密の値を置くファイルが一度でも入ったかを、名前だけで探す。中身は読まない(スキル criteria の security の 13.3.1)
import { basename } from "node:path";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";

const USAGE = `usage: node <skills>/audit-security/scripts/secret-file-names.ts
Searches the history of origin's branches, the tags and the checked out commit for files named
like one that holds a secret (.dev.vars, .env, a private key). Prints names, never contents.`;

// 値のない見本(.dev.vars.example、.env.sample 等)
const EXAMPLE = /\.(?:example|sample|template)$/;
const SECRET_NAMES = [
  // 名前の後ろに何か付いたもの(.dev.vars.production・.env.local)と、.envrc も
  /^\.(dev\.vars|env)/,
  /^\.netrc$/,
  /^credentials/i,
  /^id_(rsa|dsa|ecdsa|ed25519)$/,
  /\.(pem|key|p12|pfx|jks|keystore)$/i,
];

function printNames(shell: Shell): void {
  if (shell.read("git", ["rev-parse", "--is-shallow-repository"]) === "true") {
    throw new Error("The history is cut off (a shallow clone): run git fetch --unshallow first");
  }
  const log = shell.read("git", [
    // 日本語等の名前を、読める形のまま出す
    "-c",
    "core.quotePath=false",
    "log",
    // 公開したものだけを見る(手元だけのブランチは入れない)
    "--remotes=origin",
    "--tags",
    // merge の中で足したファイルも、名前を変えてできたファイルも拾う
    "-m",
    "--no-renames",
    "--diff-filter=A",
    "--name-only",
    "--format=commit %h",
    "HEAD",
  ]);
  // 名前 → 初めに足したコミット(新しい方から並ぶため、後のもので上書きする。merge では、親ごとに同じ名前が出る)
  const added = new Map<string, string>();
  let commit = "";
  for (const line of log.split("\n").filter(Boolean)) {
    if (/^commit [0-9a-f]+$/.test(line)) {
      commit = line;
    } else {
      added.set(line, commit);
    }
  }
  const found = [...added].filter(([path]) => {
    const name = basename(path);
    return !EXAMPLE.test(name) && SECRET_NAMES.some((pattern) => pattern.test(name));
  });
  console.log(`Looked at ${added.size} file names`);
  if (found.length === 0) console.log("None is named like a secret file");
  for (const [path, first] of found) console.log(`${path} (added in ${first})`);
}

// 終わりの番号を返す
export function main(args: string[], shell: Shell): number {
  const read = readArgs({}, ({ positionals }) => positionals.length === 0, args);
  if ("help" in read) return showUsage(USAGE, read);
  try {
    printNames(shell);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
