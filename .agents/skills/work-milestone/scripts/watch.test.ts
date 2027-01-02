import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { GITHUB_TIME_LIMIT_MS } from "../../working-rules/scripts/github-list.ts";
import { check, CI, listed, PASSED, UNNAMED_CI } from "../../working-rules/scripts/test/checks.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { GIVE_UP_TRIES, main, RATE_LIMIT_TRIES } from "./watch.ts";

const API = "gh api repos/{owner}/{repo}/";
const SITE = "https://github.com/owner/repo";
const START = "2027-01-01T10:00:00Z";
const LATER = "2027-01-01T11:00:00Z";
const EARLIER = "2027-01-01T09:00:00Z";
const MARK = "<!-- from the session -->";
const HEAD = "abcdef0123";

// 見張り始めてから書かれた issue
const issue = (number: number, changes: object = {}) => ({
  number,
  title: `Title ${number}`,
  body: "Text",
  url: `${SITE}/issues/${number}`,
  created_at: LATER,
  updated_at: LATER,
  author_association: "MEMBER",
  isPullRequest: false,
  merged_at: null,
  ...changes,
});
const oldIssue = (number: number) => issue(number, { created_at: EARLIER });
const merged = (number: number, changes: object = {}) =>
  issue(number, {
    url: `${SITE}/pull/${number}`,
    created_at: EARLIER,
    isPullRequest: true,
    merged_at: LATER,
    ...changes,
  });
const comment = (id: number, number: number, changes: object = {}) => ({
  id,
  body: "Text",
  url: `${SITE}/issues/${number}#issuecomment-${id}`,
  issue: `https://api.github.com/repos/owner/repo/issues/${number}`,
  updated_at: LATER,
  author_association: "MEMBER",
  ...changes,
});
const pull = (number: number, head = HEAD, base = "main") => ({
  number,
  title: `Title ${number}`,
  url: `${SITE}/pull/${number}`,
  base,
  head,
});
const member = (number: number) => ({
  number,
  title: `Title ${number}`,
  url: `${SITE}/issues/${number}`,
});

const CHECKS = `${API}commits/${HEAD}/check-runs`;
const failed = listed(check(1, "static"), check(2, "test", "failure"));
const running = listed(check(1, "static"), check(2, "test", null));

// gh 2.89.0 の言葉。2つ目は、サインインしていないとき
const SIGN_IN_REFUSALS = [
  "gh: Bad credentials (HTTP 401)",
  "To get started with GitHub CLI, please run:  gh auth login",
];
const SIGN_IN_AGAIN = expect.stringMatching(/working one.* start the watch again/);

// GitHub の答え。配列なら、見るたびに次のもの
interface GitHub {
  newest?: string;
  issues?: string | string[];
  comments?: string | string[];
  pulls?: string | string[];
  members?: string | string[];
  // コマンドの初めの部分から、その答えへ
  checks?: Record<string, string | string[]>;
}

describe("main", () => {
  let folder: string;
  let printed: string[];
  let errors: string[];

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "watch-"));
    printed = [];
    errors = [];
    vi.spyOn(console, "log").mockImplementation((line) => void printed.push(line));
    vi.spyOn(console, "error").mockImplementation((line) => void errors.push(line));
  });

  afterEach(() => rmSync(folder, { recursive: true }));

  // 1度動かす。何も起きないまま待ち続ければ、3度目の間で止める
  async function run(
    github: GitHub,
    { args = ["7"], fails = [] as string[], pauses = 3, ci = CI, refusals = [] as string[] } = {},
  ) {
    printed = [];
    errors = [];
    const shell = fakeShell(fails, {
      "git rev-parse --path-format=absolute --git-common-dir": folder,
      [`${API}issues?state=all&sort=updated&per_page=1 --jq .[].updated_at`]:
        github.newest ?? START,
      [`${API}issues?state=all&since=`]: github.issues ?? "",
      [`${API}issues/comments`]: github.comments ?? "",
      [`${API}issues/3 --jq .title`]: "Title 3",
      [`${API}issues?milestone=`]: github.members ?? "",
      [`${API}pulls`]: github.pulls ?? "",
      ...github.checks,
    });
    // 決めた分だけ、どの gh も、その言葉で断る
    const left = [...refusals];
    const { read } = shell;
    const limits: (number | undefined)[] = [];
    shell.read = (command, ...rest) => {
      if (command === "gh") limits.push(rest[2]);
      const refusal = command === "gh" ? left.shift() : undefined;
      if (refusal !== undefined) throw new Error(`Command failed: gh api\n${refusal}`);
      return read(command, ...rest);
    };
    // 既定のブランチの名前を聞く git
    const { attempt } = shell;
    shell.attempt = (...call) => {
      limits.push(call[3]);
      return attempt(...call);
    };
    let paused = 0;
    const code = await main(
      args,
      shell,
      async () => {
        paused += 1;
        if (paused === pauses) throw new Error("still waiting");
      },
      () => ci,
    );
    return { code, paused, ran: shell.ran, limits };
  }

  // 起きたことがなく、待ち続けていたか
  const isWaiting = () => errors.includes("still waiting");

  describe("初めて動かすと", () => {
    it("知っているとしたものを出し、待たずに終わる", async () => {
      const { code, paused } = await run({
        issues: listed(issue(1, { created_at: EARLIER, updated_at: START })),
        members: listed(member(1), member(2)),
        pulls: listed(pull(5)),
        checks: { [CHECKS]: PASSED },
      });
      expect({ code, paused }).toEqual({ code: 0, paused: 0 });
      expect(printed).toEqual([
        `First run. Taken as known: all up to ${START}, 2 issues in the milestone (closed ones too)`,
        `checks passed at abcdef0: #5 ${SITE}/pull/5 Title 5`,
      ]);
    });

    it("そこで出したものは、次からは出さない", async () => {
      const github = {
        members: listed(member(1)),
        pulls: listed(pull(5)),
        checks: { [CHECKS]: PASSED },
      };
      await run(github);
      await run(github);
      expect(printed).toEqual([]);
      expect(isWaiting()).toBe(true);
    });

    it("知っているものがなくても、待たずに終わる", async () => {
      expect((await run({})).paused).toBe(0);
      expect(printed).toHaveLength(1);
    });

    it("issue がまだ1つもなくても動き、次に最初の issue を出す", async () => {
      expect((await run({ newest: "" })).code).toBe(0);
      const { ran } = await run({ issues: listed(issue(3)) });
      expect(printed).toEqual([`issue opened: #3 ${SITE}/issues/3 Title 3`]);
      // 1970年の初めでは、GitHub が issue を返さない
      expect(ran.join("\n")).toContain("since=1999-12-31T23:58:00.000Z");
    });

    it.each(["issues?state=all&sort=updated", "pulls"])(
      "%s を読めなければ、待たずにわけを出して終わり、次も初めてとして動く",
      async (path) => {
        const { ran } = await run({}, { args: ["8"] });
        const command = ran.find((line) => line.startsWith(`${API}${path}`))!;
        const { code, paused } = await run({}, { fails: [command] });
        expect({ code, paused, errors }).toEqual({
          code: 1,
          paused: 0,
          errors: [`failed: ${command}`],
        });
        await run({});
        expect(printed[0]).toContain("First run.");
      },
    );
  });

  it("初めてでも、サインインを断られたら、することを出して終わる", async () => {
    const { code, paused } = await run({}, { refusals: [SIGN_IN_REFUSALS[0]!] });
    expect({ code, paused }).toEqual({ code: 1, paused: 0 });
    expect(errors.at(-1)).toEqual(SIGN_IN_AGAIN);
  });

  it("gh がホストを知らないだけなら、サインインのことは言わない", async () => {
    const refusal =
      "none of the git remotes configured for this repository point to a known GitHub host. To tell gh about a new GitHub host, please use `gh auth login`";
    const { code } = await run({}, { refusals: [refusal] });
    expect({ code, errors }).toEqual({ code: 1, errors: [expect.stringContaining(refusal)] });
  });

  describe("2度目からは", () => {
    beforeEach(async () => {
      await run({ members: listed(member(1)) });
    });

    it.each<[string, GitHub, string]>([
      ["開かれた issue", { issues: listed(issue(3)) }, `issue opened: #3 ${SITE}/issues/3 Title 3`],
      ["マージされた PR", { issues: listed(merged(5)) }, `merged: #5 ${SITE}/pull/5 Title 5`],
      [
        "題のわかる issue へのコメント",
        { issues: listed(oldIssue(2), oldIssue(3)), comments: listed(comment(80, 3)) },
        `comment: #3 ${SITE}/issues/3#issuecomment-80 Title 3`,
      ],
      [
        "issue を読んだ直後に書かれたコメント",
        { comments: listed(comment(80, 3)) },
        `comment: #3 ${SITE}/issues/3#issuecomment-80 Title 3`,
      ],
      [
        "通った checks",
        { pulls: listed(pull(5)), checks: { [CHECKS]: PASSED } },
        `checks passed at abcdef0: #5 ${SITE}/pull/5 Title 5`,
      ],
      [
        "落ちた checks",
        { pulls: listed(pull(5)), checks: { [CHECKS]: failed } },
        `checks failed at abcdef0: #5 ${SITE}/pull/5 Title 5`,
      ],
      [
        "マイルストーンに入った issue",
        { members: listed(member(1), member(2)) },
        `joined the milestone: #2 ${SITE}/issues/2 Title 2`,
      ],
      [
        "マイルストーンを出た issue",
        { members: "" },
        `left the milestone: #1 ${SITE}/issues/1 Title 1`,
      ],
    ])("%sを、1行で1度だけ出して終わる", async (_, happened, line) => {
      const github = { members: listed(member(1)), ...happened };
      const { code, paused } = await run(github);
      expect({ code, paused, printed }).toEqual({ code: 0, paused: 0, printed: [line] });
      await run(github);
      expect(printed).toEqual([]);
      expect(isWaiting()).toBe(true);
    });

    it.each<[string, GitHub]>([
      ["見張る前からの issue が変わっても", { issues: listed(oldIssue(3)) }],
      [
        "PR が開いただけでは",
        { issues: listed(merged(5, { created_at: LATER, merged_at: null })) },
      ],
      [
        "見張る前にマージされた PR が変わっても",
        { issues: listed(merged(5, { merged_at: EARLIER })) },
      ],
      ["見張る前のコメントは", { comments: listed(comment(80, 3, { updated_at: EARLIER })) }],
      [
        "PR へのコメントは",
        { comments: listed(comment(80, 5, { url: `${SITE}/pull/5#issuecomment-80` })) },
      ],
      ["印のある、自分のコメントは", { comments: listed(comment(80, 3, { body: `A\n${MARK}` })) }],
      ["印のある、自分の issue は", { issues: listed(issue(3, { body: `A\n${MARK}` })) }],
      ["終わっていない checks は", { pulls: listed(pull(5)), checks: { [CHECKS]: running } }],
    ])("%s、出さずに待つ", async (_, github) => {
      await run({ members: listed(member(1)), ...github });
      expect(printed).toEqual([]);
      expect(isWaiting()).toBe(true);
    });

    it("リポジトリに関わらない人が印を書いても、出す", async () => {
      const body = `Hidden ${MARK}`;
      await run({
        members: listed(member(1)),
        comments: listed(comment(80, 3, { body, author_association: "NONE" })),
      });
      expect(printed).toHaveLength(1);
    });

    it.each(["OWNER", "MEMBER", "COLLABORATOR"])(
      "%s が印を書いたコメントは、出さない",
      async (author_association) => {
        const body = `A ${MARK}`;
        await run({
          members: listed(member(1)),
          comments: listed(comment(80, 3, { body, author_association })),
        });
        expect(printed).toEqual([]);
      },
    );

    it("見張り始めたのと同じ秒に起きたことも、出す", async () => {
      await run({
        members: listed(member(1)),
        issues: listed(issue(3, { created_at: START }), merged(5, { merged_at: START })),
        comments: listed(comment(80, 3, { updated_at: START })),
      });
      expect(printed).toHaveLength(3);
    });

    it("前に見た一番新しい変更より前のことが、遅れて一覧に出ても、出す", async () => {
      const members = listed(member(1));
      await run({ members, issues: listed(issue(3)) });
      await run({ members });
      await run({ members, issues: listed(issue(4, { created_at: "2027-01-01T10:59:00Z" })) });
      expect(printed).toEqual([`issue opened: #4 ${SITE}/issues/4 Title 4`]);
    });

    it("出す途中で止められたら、次にもう一度出す", async () => {
      const github = { members: listed(member(1)), issues: listed(issue(3)) };
      vi.mocked(console.log).mockImplementationOnce(() => {
        throw new Error("stopped");
      });
      expect((await run(github)).code).toBe(1);
      await run(github);
      expect(printed).toHaveLength(1);
    });

    it("通った checks は、もう読まない", async () => {
      const github = {
        members: listed(member(1)),
        pulls: listed(pull(5)),
        checks: { [CHECKS]: PASSED },
      };
      expect((await run(github)).ran.some((line) => line.startsWith(CHECKS))).toBe(true);
      expect((await run(github)).ran.some((line) => line.startsWith(CHECKS))).toBe(false);
    });

    // 偽物の gh は --jq を読まないため、何をどう読むかは、頼み方そのものを見る。閉じた issue も、マイルストーンにあるとする
    it("issue、コメント、開いた PR、マイルストーンを、決まった形で読む(2つの読み取りの間に書かれたコメントを飛ばさないよう、issue が先)", async () => {
      const { ran } = await run({ members: listed(member(1)) }, { pauses: 1 });
      const since = "since=2027-01-01T09:58:00.000Z&per_page=100";
      expect(ran.slice(1)).toEqual([
        `${API}issues?state=all&${since} --paginate --jq .[] | {number, title, body, url: .html_url, created_at, updated_at, author_association, isPullRequest: (.pull_request != null), merged_at: .pull_request.merged_at}`,
        `${API}issues/comments?${since} --paginate --jq .[] | {id, body, url: .html_url, issue: .issue_url, updated_at, author_association}`,
        `${API}pulls?state=open&per_page=100 --paginate --jq .[] | {number, title, url: .html_url, base: .base.ref, head: .head.sha}`,
        `${API}issues?milestone=7&state=all&per_page=100 --paginate --jq .[] | select(.pull_request | not) | {number, title, url: .html_url}`,
      ]);
    });

    it("同じ issue に同じ秒に書かれたコメントも、どちらも出す", async () => {
      const members = listed(member(1));
      await run({ members, comments: listed(comment(80, 3)) });
      await run({ members, comments: listed(comment(80, 3), comment(81, 3)) });
      expect(printed).toEqual([`comment: #3 ${SITE}/issues/3#issuecomment-81 Title 3`]);
    });

    it("何も書かれていない issue も出す", async () => {
      await run({ members: listed(member(1)), issues: listed(issue(3, { body: null })) });
      expect(printed).toHaveLength(1);
    });

    it("何も起きなければ、起きるまで間を置いて見直す", async () => {
      const members = listed(member(1));
      const { paused } = await run({ members, issues: ["", "", listed(issue(3))] });
      expect(paused).toBe(2);
      expect(printed).toEqual([`issue opened: #3 ${SITE}/issues/3 Title 3`]);
    });

    it("一度に起きたことは、全部出す", async () => {
      await run({
        members: listed(member(1), member(3)),
        issues: listed(issue(3), merged(5)),
      });
      expect(printed.map((line) => line.split(":")[0])).toEqual([
        "issue opened",
        "merged",
        "joined the milestone",
      ]);
    });

    it("直されたコメントは、もう一度出す", async () => {
      const members = listed(member(1));
      await run({ members, comments: listed(comment(80, 3)) });
      const edited = comment(80, 3, { updated_at: "2027-01-01T12:00:00Z" });
      await run({ members, comments: listed(edited) });
      expect(printed).toEqual([`comment: #3 ${SITE}/issues/3#issuecomment-80 Title 3`]);
    });

    it("題の改行と、端末を操る文字や並びを変える文字を落とし、1行にする", async () => {
      const title = "A\nmerged: #9\u001b[2J\u202e B";
      await run({ members: listed(member(1)), issues: listed(issue(3, { title })) });
      expect(printed).toEqual([`issue opened: #3 ${SITE}/issues/3 A merged: #9 [2J B`]);
    });

    it("前に見た一番新しい変更の、2分前から読む", async () => {
      const members = listed(member(1));
      await run({
        members,
        issues: listed(issue(3), issue(2, { created_at: EARLIER, updated_at: START })),
      });
      const { ran } = await run({ members });
      const since = "since=2027-01-01T10:58:00.000Z&per_page=100";
      expect(ran.some((line) => line.startsWith(`${API}issues?state=all&${since}`))).toBe(true);
      expect(ran.some((line) => line.startsWith(`${API}issues/comments?${since}`))).toBe(true);
    });

    it("頭が変わった PR は、新しい checks が終わると、また出す", async () => {
      const members = listed(member(1));
      await run({ members, pulls: listed(pull(5)), checks: { [CHECKS]: PASSED } });
      const next = `${API}commits/1234567890/check-runs`;
      await run({ members, pulls: listed(pull(5, "1234567890")), checks: { [next]: PASSED } });
      expect(printed).toEqual([`checks passed at 1234567: #5 ${SITE}/pull/5 Title 5`]);
    });

    it.each([
      ["通れば", "checks passed", listed(check(1, "static"), check(3, "test"))],
      ["また落ちれば", "checks failed", listed(check(1, "static"), check(3, "test", "failure"))],
    ])("落ちた checks を動かし直して%s、また出す", async (_, line, rerun) => {
      const github = { members: listed(member(1)), pulls: listed(pull(5)) };
      await run({ ...github, checks: { [CHECKS]: failed } });
      await run({ ...github, checks: { [CHECKS]: rerun } });
      expect(printed).toEqual([`${line} at abcdef0: #5 ${SITE}/pull/5 Title 5`]);
    });

    it("必須のものの名前がわからなければ、通ったと出した後に落ちた checks も出す", async () => {
      const github = { members: listed(member(1)), pulls: listed(pull(5)) };
      const build = check(1, "build");
      await run({ ...github, checks: { [CHECKS]: listed(build) } }, { ci: UNNAMED_CI });
      const failed = listed(build, check(2, "e2e", "failure"));
      await run({ ...github, checks: { [CHECKS]: failed } }, { ci: UNNAMED_CI });
      expect(printed).toEqual([`checks failed at abcdef0: #5 ${SITE}/pull/5 Title 5`]);
    });

    it("必須のものの名前がわからなければ、落ちた checks を動かし直して通ったのも、1度だけ出す", async () => {
      const github = { members: listed(member(1)), pulls: listed(pull(5)) };
      const look = (...checks: object[]) =>
        run({ ...github, checks: { [CHECKS]: listed(...checks) } }, { ci: UNNAMED_CI });
      const passed = [`checks passed at abcdef0: #5 ${SITE}/pull/5 Title 5`];
      await look(check(1, "e2e"));
      await look(check(2, "e2e", "failure"));
      await look(check(3, "e2e"));
      expect(printed).toEqual(passed);
      await look(check(3, "e2e"));
      expect(printed).toEqual([]);
      expect(isWaiting()).toBe(true);
    });

    it.each(["main", "first"])(
      "何も待たないと決めてあれば、%s に入る PR の checks が落ちていても、何も出さない",
      async (base) => {
        const github = { members: listed(member(1)), pulls: listed(pull(5, HEAD, base)) };
        await run({ ...github, checks: { [CHECKS]: failed } }, { ci: [] });
        expect(printed.filter((line) => line.startsWith("checks"))).toEqual([]);
      },
    );

    it("main に入らない PR では、全部の checks を待つ", async () => {
      await run({
        members: listed(member(1)),
        pulls: listed(pull(5, HEAD, "first")),
        checks: { [CHECKS]: `${PASSED}\n${listed(check(3, "assign", null))}` },
      });
      expect(printed).toEqual([]);
      expect(isWaiting()).toBe(true);
    });

    it("一部を読めなければ、その回は何も出さず、見たことにもせずに見直す", async () => {
      const members = listed(member(1));
      const { ran } = await run({ members });
      const command = ran.find((line) => line.startsWith(`${API}issues?milestone=`))!;
      const { paused, code } = await run(
        { members, issues: listed(issue(3)) },
        { fails: [command] },
      );
      expect({ paused, code }).toEqual({ paused: 1, code: 0 });
      expect(printed).toEqual([`issue opened: #3 ${SITE}/issues/3 Title 3`]);
    });

    it("続けて決めた回数読めなければ、わけを出して終わり、起きたことは次に出す", async () => {
      const members = listed(member(1));
      const { ran } = await run({ members });
      const command = ran.find((line) => line.startsWith(`${API}pulls`))!;
      const github = { members, issues: listed(issue(3)) };
      const fails = Array<string>(GIVE_UP_TRIES).fill(command);
      const { code, paused } = await run(github, { fails, pauses: GIVE_UP_TRIES });
      expect({ code, paused, errors, printed }).toEqual({
        code: 1,
        paused: GIVE_UP_TRIES - 1,
        errors: [`failed: ${command}`, `failed: ${command}`],
        printed: [],
      });
      await run(github);
      expect(printed).toHaveLength(1);
    });

    it.each(SIGN_IN_REFUSALS)(
      "サインインを断られたら(%s)、待たずに、することを出して終わり、起きたことは次に出す",
      async (refusal) => {
        const github = { members: listed(member(1)), issues: listed(issue(3)) };
        const { code, paused } = await run(github, { refusals: [refusal] });
        expect({ code, paused, printed }).toEqual({ code: 1, paused: 0, printed: [] });
        expect(errors).toEqual([expect.stringContaining(refusal), SIGN_IN_AGAIN]);
        await run(github);
        expect(printed).toHaveLength(1);
      },
    );

    it("待っている間にサインインを断られても、そこで終わる", async () => {
      const refusals = ["error connecting to api.github.com", SIGN_IN_REFUSALS[0]!];
      const { code, paused } = await run({}, { refusals });
      expect({ code, paused }).toEqual({ code: 1, paused: 1 });
      expect(errors.at(-1)).toEqual(SIGN_IN_AGAIN);
    });

    it.each([
      "gh: API rate limit exceeded for user ID 1. (HTTP 403)",
      "gh: You have exceeded a secondary rate limit. Please wait a few minutes before you try again. (HTTP 429)",
    ])("上限に達したら(%s)、戻るまで長く待ってから終わる", async (refusal) => {
      const refusals = Array<string>(RATE_LIMIT_TRIES).fill(refusal);
      const { code, paused } = await run({}, { refusals, pauses: RATE_LIMIT_TRIES });
      expect({ code, paused }).toEqual({ code: 1, paused: RATE_LIMIT_TRIES - 1 });
      expect(errors).toEqual(Array(2).fill(expect.stringContaining(refusal)));
    });

    it("上限で長く待った後に、ほかのわけで読めなくなったら、そこで終わる", async () => {
      const limited = Array<string>(GIVE_UP_TRIES).fill("gh: API rate limit exceeded (HTTP 403)");
      const refusals = [...limited, "error connecting to api.github.com"];
      const { code, paused } = await run({}, { refusals, pauses: RATE_LIMIT_TRIES });
      expect({ code, paused }).toEqual({ code: 1, paused: GIVE_UP_TRIES });
    });

    it("上限でない 403 は、長くは待たない", async () => {
      const refusal = "gh: Resource not accessible by integration (HTTP 403)";
      const refusals = Array<string>(GIVE_UP_TRIES).fill(refusal);
      const { code, paused } = await run({}, { refusals, pauses: RATE_LIMIT_TRIES });
      expect({ code, paused }).toEqual({ code: 1, paused: GIVE_UP_TRIES - 1 });
    });

    it("読めないことが、間をあけて決めた回数に届いても、待ち続ける", async () => {
      // JSON でない答えは、読めなかったのと同じになる
      const broken = Array<string>(GIVE_UP_TRIES - 1).fill("broken");
      const { code } = await run(
        {
          members: listed(member(1)),
          pulls: [...broken, "", ...broken, listed(pull(5))],
          checks: { [CHECKS]: PASSED },
        },
        { pauses: 2 * GIVE_UP_TRIES },
      );
      expect(code).toBe(0);
      // 続けて読めない間ごとに、わけは1度だけ
      expect(errors).toHaveLength(2);
      expect(printed).toHaveLength(1);
    });
  });

  it("初めても2度目からも、GitHub のどの読み取りにも、答えを待つ上限を付ける", async () => {
    const github = {
      comments: listed(comment(80, 3)),
      pulls: listed(pull(5)),
      checks: { [CHECKS]: PASSED },
    };
    // 初めては、一番新しい変更の時刻とマイルストーンも先に読む。既定のブランチ(2通り)は、checks を見るときだけ聞く。コメントの題は、どちらも読みに行く
    expect((await run(github)).limits).toEqual(Array(10).fill(GITHUB_TIME_LIMIT_MS));
    const next = { ...github, comments: listed(comment(81, 3)) };
    expect((await run(next)).limits).toEqual(Array(5).fill(GITHUB_TIME_LIMIT_MS));
  });

  it("マイルストーンを渡さなければ、出入りを見ず、別のファイルに残す", async () => {
    await run({ members: listed(member(1)) });
    const { ran } = await run({ members: listed(member(1)) }, { args: [] });
    expect(printed).toEqual([`First run. Taken as known: all up to ${START}`]);
    expect(ran.filter((line) => line.includes("milestone="))).toEqual([]);
    expect(existsSync(join(folder, "watch-all.json"))).toBe(true);
    expect(existsSync(join(folder, "watch-7.json"))).toBe(true);
  });

  it.each([[["7", "8"]], [["0"]], [["-1"]], [["0.3.0"]], [["7&state=open"]], [[""]], [["--all"]]])(
    "%j には、使い方を出して止まる",
    async (args) => {
      const { code, ran } = await run({}, { args });
      expect({ code, ran }).toEqual({ code: WRONG_ARGS, ran: [] });
      expect(errors.join()).toContain("usage:");
    },
  );
});
