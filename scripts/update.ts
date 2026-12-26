// npm run update -- <tag>: 手元のクローンを <tag> のリリースに切り替えて、デプロイする。
// リリースによっては、ほかの手順も要る(リリースノートに書く)。そのため、最新を選ばず、人が選んだものを受け取る。
// 途中でこのファイルも新しいリリースのものに入れ替わる。読み込み済みの古い版が最後まで動くよう、import は
// 初めに済むものだけにし、npm ci が消す node_modules からは読み込まない。
// 新しいリリースで動かすのは、mise install・npm ci・npm run deploy だけ。デプロイに要る手順が増えたら、
// ここではなく npm run deploy に足す(ここに足しても、いま古い版にいる人には届かない)
import { readArgs, showUsage } from "./args.ts";
import { failureText, printFailure } from "./failure.ts";
import { realShell, runOrThrow, type Shell } from "./shell.ts";

const USAGE = "usage: npm run update -- <tag>   (a release, such as v0.3.0)";

// 止まったら、理由に、手元とデプロイがどうなったかと、次にすることを添える(explain は、止まってから呼ぶ)
function orExplain(step: () => void, explain: () => string): void {
  try {
    step();
  } catch (error) {
    throw new Error(`${failureText(error)}\n\n${explain()}`);
  }
}

interface Position {
  commit: string;
  // 人に見せる名前(リリースでなければ、近いタグとコミット)。取ってきたタグで、同じコミットのまま変わることがある
  name: string;
}
const positionOf = (shell: Shell): Position => ({
  commit: shell.read("git", ["rev-parse", "HEAD"]),
  name: shell.read("git", ["describe", "--tags", "--always"]),
});

function positionIfKnown(shell: Shell): Position | undefined {
  try {
    return positionOf(shell);
  } catch {
    return undefined;
  }
}

// 取り出しまでに止まったときの、手元の状態と、次にすること。git checkout は、取り出した後で失敗で終わることがある
// (post-checkout のフック等)ため、元のままとは決めず、git に聞く
function afterFailedCheckout(shell: Shell, before: Position, again: string): string {
  const now = positionIfKnown(shell);
  if (now?.commit === before.commit) {
    return `The clone is still at ${before.name}, and nothing was deployed. Once this is fixed, run the command again.`;
  }
  const where = now
    ? `now at ${now.name} (it was ${before.name})`
    : `no longer known to be at ${before.name}`;
  return `The clone is ${where}, but nothing was deployed. Once this is fixed, run:\n  mise install\n  ${again}`;
}

// git が無視するファイル(app.config.local.ts と .dev.vars.production)は、ここには出ない。
// --no-optional-locks がないと、ディスクがいっぱいのとき、git status も失敗する。
// --untracked-files は、新しいファイルを出さない設定(status.showUntrackedFiles)の人でも、出すため
const changedFiles = (shell: Shell): string =>
  shell.read("git", ["--no-optional-locks", "status", "--porcelain", "--untracked-files=normal"]);

// 取り出した後で、取り出されているリリースと合わないファイルがあれば、その説明。取り出す前は変更がなかったので、
// 入れ替わらずに残ったもの、途中で止まる前に入れ替わったもの、前のリリースだけが無視していたもの(取り出しの失敗ではない)のどれか
function unfitFiles(shell: Shell): string | undefined {
  try {
    if (!changedFiles(shell)) return undefined;
    return `Some files don't fit the release that is checked out. If git shows an error or a warning above, fix its cause first. Then "git status -u" lists the files, and "git stash -u" sets them aside.`;
  } catch (error) {
    return `Whether the files fit the release isn't known: ${failureText(error)}`;
  }
}

function checkOut(shell: Shell, tag: string): void {
  // 取り出した後で、mise がないと分かって止まらないように
  if (!shell.succeeds("mise", ["--version"])) {
    throw new Error("mise was not found. Install it: https://mise.jdx.dev");
  }
  // 新しいファイルでも止めるのは、リリースにないものをビルドに混ぜないため
  const changes = changedFiles(shell);
  if (changes) {
    throw new Error(
      `The clone has local changes. Undo them, or set them aside with "git stash -u":\n${changes}`,
    );
  }
  runOrThrow(shell, "git", ["fetch", "--tags"]);
  // refs/tags/ から書いて、同じ名前のブランチを取り違えない。rev-parse は v0.2.0~1 なども通すので使わない
  const ref = `refs/tags/${tag}`;
  if (!shell.succeeds("git", ["show-ref", "--verify", "--quiet", ref])) {
    throw new Error(
      `There is no release tagged ${tag}. See https://github.com/oborodice/meep/releases`,
    );
  }
  // -q にすると、どのブランチにもないコミットから離れるときの git の警告も消える。長い案内だけを止める
  const reasons: string[] = [];
  try {
    runOrThrow(shell, "git", ["-c", "advice.detachedHead=false", "checkout", ref]);
  } catch (error) {
    reasons.push(failureText(error));
  }
  // 消せない・書けないファイルがあっても、git checkout は 0 で終わることがあるため、成功しても確かめる
  const unfit = unfitFiles(shell);
  if (unfit) reasons.push(unfit);
  if (reasons.length > 0) throw new Error(reasons.join("\n"));
}

function update(shell: Shell, tag: string): void {
  const again = `npm run update -- ${tag}`;
  const before = positionOf(shell);
  orExplain(
    () => checkOut(shell, tag),
    () => afterFailedCheckout(shell, before, again),
  );
  // Ctrl-C で止めると、下の説明は出ない。いまの状態を先に出しておく
  console.log(`${tag} is checked out (it was ${before.name}), but not deployed yet.`);

  const notDeployed = `${tag} is checked out, but nothing was deployed. Once this is fixed, run:`;
  // mise.toml の指す Node.js がまだないと、npm も動かないことがあるので、先に mise install を打ってもらう
  orExplain(
    () => runOrThrow(shell, "mise", ["install"]),
    () => `${notDeployed}\n  mise install\n  ${again}`,
  );
  // このプロセスの PATH は古い Node.js のままなので、npm は mise exec を通して、新しい版で動かす
  orExplain(
    () => runOrThrow(shell, "mise", ["exec", "--", "npm", "ci"]),
    () => `${notDeployed}\n  ${again}`,
  );
  // どこまで進んだかは、新しいリリースの deploy だけが知っている
  orExplain(
    () => runOrThrow(shell, "mise", ["exec", "--", "npm", "run", "deploy"]),
    () => `${tag} is checked out, but its deploy didn't finish; the output above shows where it stopped.
Unless "cf deploy" had finished, your Meep still runs the release it ran before.
Deploying again is safe. Once this is fixed, run:\n  ${again}`,
  );
}

// 終わりの番号を返す
export function main(args: string[], shell: Shell): number {
  const read = readArgs({}, (parsed) => parsed.positionals.length === 1, args);
  if ("help" in read) return showUsage(USAGE, read);
  try {
    update(shell, read.positionals[0]!);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
