import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { realShell } from "../../working-rules/scripts/shell.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import {
  ANSWER_NO_ENV,
  CF_ENV,
  commandsFile,
  FAIL_AFTER_ENV,
  FAIL_ENV,
  main,
  NTH_ENV,
  readAccount,
  SKIP_ENV,
  writeAccount,
} from "./stand-in.ts";

// 1つ目にできた D1 の ID
const ID = "00000000-0000-4000-9000-000000000000";
const LIST = ["d1", "list", "--name", "meep", "--quiet"];
let folder: string;

// 写しの中で動く
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "stand-in-test-"));
  mkdirSync(join(folder, "clone/node_modules/.bin"), { recursive: true });
  mkdirSync(join(folder, "bin"));
  writeFileSync(join(folder, "bin/cf"), "stand-in");
  writeFileSync(commandsFile(folder), "");
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => rmSync(folder, { recursive: true }));

const commands = () => readFileSync(commandsFile(folder), "utf8");
// 渡した名前の D1 があるアカウントにする
const putDatabases = (...databases: string[]) =>
  writeAccount(folder, { ...readAccount(folder), databases });
// 本物の cf を動かしたコマンドの、cf に渡した引数
const toRealCf = (ran: string[]) => ran.map((line) => line.split("node_modules/cf/bin/cf ")[1]);

it("デプロイは作り物の API に任せ、成功しても、出した版を自分では決めない", () => {
  const shell = fakeShell([]);
  expect(main([folder, "cf", "deploy", "--prebuilt"], shell, {})).toBe(0);
  expect(shell.ran).toEqual([
    expect.stringMatching(new RegExp(`/made-up-api\\.ts ${folder} deploy --prebuilt$`)),
  ]);
  expect(readAccount(folder).deployed).toBeNull();
});

it("本物の cf は、外につながせず、中で呼ぶコマンドも代わりを通さない", () => {
  vi.stubEnv("PATH", `${join(folder, "bin")}:/usr/bin:/bin`);
  onTestFinished(() => void vi.unstubAllEnvs());
  putDatabases("meep");
  const shell = fakeShell([]);
  main([folder, "cf", "d1", "migrations", "apply", ID], shell, {});
  for (const [name, value] of Object.entries(CF_ENV)) {
    expect(shell.ran[0]).toContain(`${name}=${value} `);
  }
  expect(shell.ran[0]).toContain(" DO_NOT_TRACK=1 ");
  expect(shell.ran[0]).toContain(" PATH=/usr/bin:/bin ");
});

it("デプロイが落ちたら、失敗する", () => {
  const shell = { ...fakeShell([]), run: () => false };
  expect(main([folder, "cf", "deploy"], shell, {})).toBe(1);
});

it("手で書いたアカウントに足りないものは、まだないとみなす", () => {
  writeFileSync(join(folder, "account.json"), '{"databases":["meep"]}');
  expect(readAccount(folder)).toEqual({
    workers: [],
    databases: ["meep"],
    buckets: [],
    deployed: null,
    deployments: 0,
    lastDeployedFrom: "wrangler",
  });
});

it("D1 の一覧は、本物と同じく、名前の一部が当たるものを返す", () => {
  main([folder, "cf", ...LIST], fakeShell([]), {});
  expect(console.log).toHaveBeenLastCalledWith("[]");
  putDatabases("meep-work", "other");
  main([folder, "cf", ...LIST], fakeShell([]), {});
  expect(console.log).toHaveBeenLastCalledWith(JSON.stringify([{ uuid: ID, name: "meep-work" }]));
});

it.each(["apply", "list"])(
  "マイグレーションの %s は、手元の、D1 ごとの置き場所に対して動かす",
  (action) => {
    putDatabases("meep-work");
    const shell = fakeShell([]);
    main([folder, "cf", "d1", "migrations", action, ID], shell, {});
    expect(toRealCf(shell.ran)).toEqual([
      `d1 migrations ${action} 00000000-0000-4000-8000-000000000001 --local --persist-to ${join(folder, "account/meep-work")}`,
    ]);
  },
);

it("2つある D1 は、ID で見分け、渡された引数も本物に渡す", () => {
  putDatabases("meep-work", "meep");
  const second = ID.replace(/0$/, "1");
  const shell = fakeShell([]);
  main([folder, "cf", "d1", "migrations", "apply", second, "--quiet"], shell, {});
  expect(toRealCf(shell.ran)[0]).toMatch(/ --quiet --local --persist-to .*\/account\/meep$/);
});

it("マイグレーションが落ちたら、失敗する", () => {
  putDatabases("meep");
  const shell = { ...fakeShell([]), run: () => false };
  expect(main([folder, "cf", "d1", "migrations", "apply", ID], shell, {})).toBe(1);
});

it("デプロイの一覧は、デプロイのたびに変わる ID を返し、Worker がなければ失敗する", () => {
  const list = [folder, "cf", "workers", "deployments", "list", "--worker", "meep", "--quiet"];
  writeAccount(folder, { ...readAccount(folder), workers: ["other"] });
  expect(main(list, fakeShell([]), {})).toBe(1);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining('"code":10007'));
  const idAfter = (deployments: number) => {
    writeAccount(folder, { ...readAccount(folder), workers: ["meep"], deployments });
    expect(main(list, fakeShell([]), {})).toBe(0);
    return JSON.parse(vi.mocked(console.log).mock.lastCall![0]).deployments[0].id;
  };
  expect(idAfter(1)).not.toBe(idAfter(2));
});

it("ない D1 にマイグレーションを当てようとしたら、失敗する", () => {
  const shell = fakeShell([]);
  expect(main([folder, "cf", "d1", "migrations", "apply", ID], shell, {})).toBe(1);
  expect(console.error).toHaveBeenCalledWith(`No D1 database has the ID ${ID}`);
  expect(shell.ran).toEqual([]);
});

it("知らない cf のコマンドは、本物に渡さずに失敗する", () => {
  const shell = fakeShell([]);
  expect(main([folder, "cf", "d1", "query", "id"], shell, {})).toBe(1);
  expect(shell.ran).toEqual([]);
});

it("npm ci の後で、入った cf(本物へのリンク)を代わりに替え、本物は残す", () => {
  const real = join(folder, "clone/node_modules/cf.js");
  const installed = join(folder, "clone/node_modules/.bin/cf");
  writeFileSync(real, "real");
  symlinkSync(real, installed);
  const shell = fakeShell([]);
  main([folder, "/usr/bin/npm", "ci"], shell, {});
  expect(shell.ran).toEqual(["/usr/bin/npm ci --ignore-scripts"]);
  expect(readFileSync(installed, "utf8")).toBe("stand-in");
  expect(readFileSync(real, "utf8")).toBe("real");
});

it("npm ci が途中で落ちても、入った cf を代わりに替えて、失敗する", () => {
  const shell = fakeShell(["/usr/bin/npm ci --ignore-scripts"]);
  expect(main([folder, "/usr/bin/npm", "ci"], shell, {})).toBe(1);
  const installed = join(folder, "clone/node_modules/.bin/cf");
  expect(readFileSync(installed, "utf8")).toBe("stand-in");
});

it("npm ci が何も入れないうちに落ちたら、ほかの理由を足さずに失敗する", () => {
  rmSync(join(folder, "clone/node_modules"), { recursive: true });
  const shell = fakeShell(["/usr/bin/npm ci --ignore-scripts"]);
  expect(main([folder, "/usr/bin/npm", "ci"], shell, {})).toBe(1);
  expect(console.error).not.toHaveBeenCalled();
});

it.each([
  ["mise は何も入れず", ["mise", "install"], []],
  ["mise は、あるかを聞かれても何も動かさず", ["mise", "--version"], []],
  ["mise exec は、渡されたコマンドを動かし", ["mise", "exec", "--", "npm", "ci"], ["npm ci"]],
  ["npm は、ci でなければ、そのまま本物を動かし", ["/bin/npm", "run", "a"], ["/bin/npm run a"]],
  ["git は、本物を動かし", ["/usr/bin/git", "status"], ["/usr/bin/git status"]],
])("%s、動いたコマンドを書き残す", (_, command, ran) => {
  const shell = fakeShell([]);
  expect(main([folder, ...command], shell, {})).toBe(0);
  expect(shell.ran).toEqual(ran);
  expect(commands()).toBe(`${command.join(" ").replace(/^\/.*\/(?=\w+ )/, "")}\n`);
});

it("本物のコマンドが失敗したら、失敗する", () => {
  expect(main([folder, "/usr/bin/git", "fetch"], fakeShell(["/usr/bin/git fetch"]), {})).toBe(1);
});

it.each([
  ["何もせずに失敗する", FAIL_ENV, 1, [], "git fetch\n  <- made to fail\n"],
  ["何もせずに成功する", SKIP_ENV, 0, [], "git fetch\n  <- skipped, as if it had gone well\n"],
  [
    "動かしてから失敗する",
    FAIL_AFTER_ENV,
    1,
    ["/usr/bin/git fetch"],
    "git fetch\n  <- done, but made to look failed\n",
  ],
])("決めたコマンドは、%s", (_, name, status, ran, text) => {
  const shell = fakeShell([]);
  expect(main([folder, "/usr/bin/git", "fetch"], shell, { [name]: "git fe" })).toBe(status);
  expect(shell.ran).toEqual(ran);
  expect(commands()).toBe(text);
  // 当てはまらないコマンドは、いつもどおり
  expect(main([folder, "/usr/bin/git", "status"], shell, { [name]: "git fe" })).toBe(0);
  expect(shell.ran.at(-1)).toBe("/usr/bin/git status");
});

it.each([
  ["成功すれば、成功する", 0, 0],
  ["失敗すれば、失敗する", 3, 1],
])(
  "No と答えると決めたコマンドは、本物を端末の中で動かし、問いに n と答える。%s",
  (_, exits, status) => {
    const asks = join(folder, "it's git");
    const answers = join(folder, "answers.txt");
    // 端末から1文字読み、渡されたものと並べて残す
    const script = [
      "#!/bin/sh",
      "[ -t 0 ] || exit 9",
      "stty -icanon",
      'echo "$1 $CI $(dd bs=1 count=1 2>/dev/null)" > "$2"',
      `exit ${exits}`,
    ];
    writeFileSync(asks, script.join("\n"), { mode: 0o755 });
    const shell = { ...fakeShell([]), run: realShell.succeeds };
    const env = { [ANSWER_NO_ENV]: "it's git" };
    expect(main([folder, asks, "a b", answers], shell, env)).toBe(status);
    expect(readFileSync(answers, "utf8")).toBe("a b false n\n");
    expect(commands()).toContain("  <- run in a terminal, with No to whatever it asked\n");
  },
);

it("何番目かを決めると、その回だけに起こす", () => {
  const env = { [FAIL_ENV]: "git fetch", [NTH_ENV]: "2" };
  const statuses = [1, 2, 3].map(() => main([folder, "/usr/bin/git", "fetch"], fakeShell([]), env));
  expect(statuses).toEqual([0, 1, 0]);
});

it("コマンドがなければ、使い方を出す", () => {
  expect(main([folder], fakeShell([]), {})).toBe(WRONG_ARGS);
});
