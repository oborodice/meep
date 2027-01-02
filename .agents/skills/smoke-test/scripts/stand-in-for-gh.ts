#!/usr/bin/env node
// 写し(throwaway-copy.ts)の中で、gh の代わりに答える。写しの隣の bin/gh が、写しにあるこのファイルへのリンクになっている。
// 通信はしない: issue・PR・コメントは隣の github.json に、GitHub の答えの形で置き、コミットは隣の origin.git から読む。
// work-issue が issue から PR と、その続きまで進むのと、監査の記録を残すのに要る分だけに答え、ほかは、ありそうな答えを返さずに失敗する
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { readCi } from "../../working-rules/scripts/wait-for-checks.ts";

const USAGE = `usage: node <skills>/smoke-test/scripts/stand-in-for-gh.ts api 'repos/{owner}/{repo}/<path>' [<options of gh api>]
Takes the place of gh in a throwaway copy, as <folder>/bin/gh; don't call it by this path. It knows
only some requests of gh api, refuses the rest, as where GraphQL is refused, and sends nothing.`;

// 実在しないホスト。答えの中のアドレスを誰かが使っても、本物には届かない
const ADDRESS = "https://github.invalid/made-up/repository";
// 履歴の文にある本物の番号(#402 等)と、取り違えない大きさ
const FIRST_NUMBER = 9001;
const USER = { login: "maintainer", type: "User" };
const REPOSITORY = { id: 1 };

interface Issue {
  number: number;
  title: string;
  body: string;
  labels: { name: string }[];
  // マージは知らない
  state: string;
}
interface Pull extends Issue {
  head: { ref: string };
  base: { ref: string };
}
interface Comment {
  id: number;
  body: string;
  issue_url: string;
}
interface State {
  issues: (Issue | Pull)[];
  comments: Comment[];
}

// 問い合わせ(?state=open)と、送る値(-f、-F)
type Values = Map<string, string[]>;
// origin.git で動かす
type Git = (...args: string[]) => string;

const unknown = (what: string) => new Error(`The stand-in for gh doesn't know ${what}`);

function found<T>(item: T | undefined): T {
  if (!item) throw new Error("gh: Not Found (HTTP 404)");
  return item;
}

const isPull = (issue: Issue | Pull): issue is Pull => "head" in issue;

// PR の、押し直すたびに変わるところも入れて返す
function showPull(git: Git, pull: Pull) {
  const side = ({ ref }: { ref: string }) => {
    return { ref, sha: git("rev-parse", "--verify", `refs/heads/${ref}`), repo: REPOSITORY };
  };
  const commits = Number(git("rev-list", "--count", `${pull.base.ref}..${pull.head.ref}`));
  return { ...pull, head: side(pull.head), base: side(pull.base), commits };
}

// request は「GET issues/<id>」の形で、id はその中の番号かコミット。take は、送られた値を1つ受け取る
function answer(
  request: string,
  id: string,
  { issues, comments }: State,
  take: (name: string) => string[] | undefined,
  git: Git,
): unknown {
  const single = (name: string) => {
    const [value, ...more] = take(name) ?? [];
    if (more.length > 0) throw unknown(`two values of ${name}`);
    return value;
  };
  const needed = (name: string) => {
    const value = single(name);
    if (value === undefined) throw new Error(`gh: ${name} is missing (HTTP 422)`);
    return value;
  };
  const labels = () => take("labels[]")?.map((name) => ({ name }));
  const issue = () => found(issues.find(({ number }) => String(number) === id));
  const pull = () => found([issue()].find(isPull));
  const range = (dots: string) => `${pull().base.ref}${dots}${pull().head.ref}`;
  const list = () => {
    const wanted = single("state") ?? "open";
    if (!["open", "closed", "all"].includes(wanted)) throw unknown(`state=${wanted}`);
    return issues.filter(({ state }) => ["all", state].includes(wanted)).toReversed();
  };
  const common = () => ({ body: needed("body"), created_at: new Date().toISOString(), user: USER });
  const add = (path: string) => {
    const number = FIRST_NUMBER + issues.length;
    const added = {
      ...common(),
      number,
      title: needed("title"),
      labels: [],
      html_url: `${ADDRESS}/${path}/${number}`,
      author_association: "OWNER",
      state: "open",
      state_reason: null,
      merged: false,
      merged_at: null,
      pull_request: path === "pull" ? {} : null,
    };
    issues.push(added);
    return added;
  };
  const edit = <T extends Issue>(edited: T): T => {
    const [title, body] = [single("title") ?? edited.title, single("body") ?? edited.body];
    return Object.assign(edited, { title, body });
  };
  const close = (closed: Issue): Issue => {
    const wanted = single("state") ?? closed.state;
    if (![closed.state, "closed"].includes(wanted)) throw unknown(`state=${wanted} there`);
    return Object.assign(closed, { state: wanted });
  };
  // GitHub と同じく、ラベルは issue の口でだけ受け取る(PR に付けるときも)
  const label = (labeled: Issue) => Object.assign(labeled, { labels: labels() ?? labeled.labels });

  switch (request) {
    case "GET issues":
      return list();
    case "POST issues":
      return label(add("issues"));
    case "GET issues/<id>":
      return issue();
    case "PATCH issues/<id>":
      return label(edit(close(issue())));
    case "GET issues/comments":
      return comments;
    case "PATCH issues/comments/<id>":
      return Object.assign(found(comments.find((comment) => String(comment.id) === id)), {
        body: needed("body"),
      });
    case "GET issues/<id>/comments": {
      const { number } = issue();
      return comments.filter(({ issue_url }) => issue_url.endsWith(`/${number}`));
    }
    case "POST issues/<id>/comments": {
      const added = {
        ...common(),
        id: comments.length + 1,
        issue_url: `${ADDRESS}/issues/${issue().number}`,
        html_url: `${ADDRESS}/issues/${id}#issuecomment-${comments.length + 1}`,
      };
      comments.push(added);
      return added;
    }
    case "GET pulls":
      return list()
        .filter(isPull)
        .map((each) => showPull(git, each));
    case "POST pulls": {
      const [head, base] = [{ ref: needed("head") }, { ref: needed("base") }];
      if (issues.some((each) => isPull(each) && each.head.ref === head.ref)) {
        throw new Error(`gh: A pull request already exists for ${head.ref} (HTTP 422)`);
      }
      const added = Object.assign(add("pull"), { head, base });
      const shown = showPull(git, added);
      if (shown.commits === 0) {
        throw new Error(`gh: No commits between ${base.ref} and ${head.ref} (HTTP 422)`);
      }
      // 本物と同じく、PR の先頭のコミットを番号で取り寄せられるように
      git("symbolic-ref", `refs/pull/${added.number}/head`, `refs/heads/${head.ref}`);
      return shown;
    }
    case "GET pulls/<id>":
      return showPull(git, pull());
    case "PATCH pulls/<id>":
      return showPull(git, edit(pull()));
    // レビューを書く口は知らないので、いつもない
    case "GET pulls/<id>/reviews":
    case "GET pulls/<id>/comments":
      return pull() && [];
    case "GET pulls/<id>/commits": {
      const commits = git("rev-list", "--reverse", range("..")).split("\n").filter(Boolean);
      // 署名(gpg)の結果を出す設定(log.showSignature)でも、メッセージだけを読む
      const message = (sha: string) => git("log", "-1", "--no-show-signature", "--format=%B", sha);
      return commits.map((sha) => ({ sha, commit: { message: message(sha) } }));
    }
    case "GET pulls/<id>/files": {
      const files = git("diff", "--name-only", "-z", range("...")).split("\0").filter(Boolean);
      return files.map((filename) => ({ filename }));
    }
    // CI は動かない。push してあるコミットなら、通ったことにする
    case "GET commits/<id>/check-runs": {
      git("cat-file", "-e", `${id}^{commit}`);
      const passed = { status: "completed", conclusion: "success", html_url: `${ADDRESS}/actions` };
      const ci = readCi();
      const names = Array.isArray(ci) ? ci : ci === "all" ? ["ci"] : [];
      return { check_runs: names.map((name, index) => ({ ...passed, id: index + 1, name })) };
    }
    default:
      throw unknown("this request");
  }
}

// name=value を、名前ごとにまとめる。-F の @ の後は、ファイルの名前(- なら標準入力)
function readValues(raw: string[], typed: string[], query: URLSearchParams): Values {
  const split = (field: string) => {
    const [, name, value] = /^([^=]+)=(.*)$/s.exec(field) ?? [];
    if (name === undefined) throw unknown(`a field without "=": ${field}`);
    return [name, value];
  };
  const read = (value: string) =>
    value.startsWith("@") ? readFileSync(value === "@-" ? 0 : value.slice(1), "utf8") : value;
  const pairs = [
    ...query,
    ...raw.map(split),
    ...typed.map(split).map(([name, value]) => [name, read(value!)]),
  ];
  const grouped = Map.groupBy(pairs, ([name]) => name!);
  return new Map([...grouped].map(([name, group]) => [name, group.map(([, value]) => value!)]));
}

// 答えにない項目を、jq は黙って null にする。スクリプトが、答えのどこにもない項目を聞き始めたら、そう言って失敗する。
// 空の一覧、ほかのところにもある名前、引用符の中の名前(.["title"])は分からず、引用符の中の文も名前と取り違えることがある
function checkFields(filter: string, json: string): void {
  // .title と、{number, title} の形の名前
  const asked = filter.matchAll(/\.([a-z_]+)|[{,]\s*([a-z_]+)\s*(?=[,}])/g);
  const names = [...asked].map(([, dotted, short]) => dotted ?? short);
  // ラベルのない issue と PR でも、ラベルの名前は聞ける
  const known = json.replaceAll('"labels":[]', '"labels":[{"name":""}]');
  const missing = names.filter((name) => !known.includes(`"${name}":`));
  // CI のないプロジェクトの checks も、空の一覧
  if (!["[]", '{"check_runs":[]}'].includes(json) && missing.length > 0)
    throw unknown(`the field ${missing.join(", ")} there (or it stands in a quoted text)`);
}

// folder は、写し(repo)と origin.git を入れたフォルダ。終わりの番号を返す
export function main(args: string[], shell: Shell, folder: string): number {
  const list = { type: "string", multiple: true, default: [] as string[] } as const;
  const parsed = readArgs(
    {
      method: { type: "string", short: "X" },
      "raw-field": { ...list, short: "f" },
      field: { ...list, short: "F" },
      paginate: { type: "boolean" },
      jq: { type: "string", short: "q" },
    },
    ({ positionals }) => positionals.length === 2 && positionals[0] === "api",
    args,
  );
  const command = ["gh", ...args].join(" ");
  if ("help" in parsed) {
    return showUsage(
      USAGE,
      parsed.help ? parsed : { help: false, reason: unknown(command).message },
    );
  }
  const { method, "raw-field": raw, field, jq } = parsed.values;
  const file = join(folder, "github.json");
  try {
    // 本物の名前で書いたリポジトリも断る: その形は、gh が代わりでなければ、写しの中からでも本物に届く
    const address = /^repos\/\{owner\}\/\{repo\}\/([^?]+)\??(.*)$/.exec(parsed.positionals[1]!);
    const [, path = "", query = ""] = address ?? [];
    const values = readValues(raw, field, new URLSearchParams(query));
    // 1度に全部を返す
    values.delete("per_page");
    const verb = method ?? (raw.length + field.length > 0 ? "POST" : "GET");
    const state: State = existsSync(file)
      ? JSON.parse(readFileSync(file, "utf8"))
      : { issues: [], comments: [] };
    const left = new Set(values.keys());
    const take = (name: string) => {
      left.delete(name);
      return values.get(name);
    };
    const git: Git = (...rest) =>
      shell.read("git", ["--git-dir", join(folder, "origin.git"), ...rest]);
    const ID = /(?<=\/)(?:\d+|[0-9a-f]{40})(?=\/|$)/;
    const request = `${verb} ${path.replace(ID, "<id>")}`;
    const json = JSON.stringify(answer(request, ID.exec(path)?.[0] ?? "", state, take, git));
    if (left.size > 0) throw unknown(`${[...left].join(", ")} there`);
    if (jq !== undefined) checkFields(jq, json);
    // null は、本物と同じく空の行に。Shell は標準入力を渡せないので、直に動かす
    const filter = `(${jq}) | if . == null then "" else . end`;
    const output =
      jq === undefined
        ? json
        : execFileSync("jq", ["-rc", filter], { input: json, encoding: "utf8" });
    if (verb !== "GET") writeFileSync(file, JSON.stringify(state, null, 2));
    process.stdout.write(output);
    return 0;
  } catch (error) {
    printFailure(error);
    console.error(`Refused, and nothing was sent: ${command}`);
    return 1;
  }
}

if (import.meta.main) {
  // bin/gh の道のりのまま渡ってくるので、写しの隣が分かる
  process.exitCode = main(process.argv.slice(2), realShell, dirname(dirname(process.argv[1]!)));
}
