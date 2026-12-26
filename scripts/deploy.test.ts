import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";
import { deploy, main } from "./deploy.ts";
import { fakeShell } from "./test/fake-shell.ts";

const BUILD = "npm run build";
const RELEASE = "git describe --tags --always";
// 秘密の値のファイルの場所は、毎回変わる
const DEPLOY = "cf deploy --prebuilt --mode production --tag v0.2.0 --secrets-file <JSON>";
const LIST = "cf d1 list --name meep --quiet";

// cf d1 list が返す D1 を、呼ばれた回ごとに渡す。fails のコマンドは失敗する
const fake = (lists: { uuid: string; name: string }[][], fails: string[] = []) =>
  fakeShell(fails, { [RELEASE]: "v0.2.0", [LIST]: lists.map((list) => JSON.stringify(list)) });
const withoutPath = (ran: string[]) =>
  ran.map((line) => line.replace(/(?<=--secrets-file ).+/, "<JSON>"));
// 動かしたコマンドのうち、版と D1 を調べるもの以外
const changes = (ran: string[]) =>
  withoutPath(ran).filter((line) => line !== RELEASE && line !== LIST);

let dir: string;
let secretsFile: string;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "deploy-test-"));
  secretsFile = join(dir, ".dev.vars.production");
  writeFileSync(secretsFile, "PASSPHRASE='my$ecret horse'\nAPI_TOKEN='made-up'\n");
});
afterAll(() => rmSync(dir, { recursive: true }));

describe("デプロイ", () => {
  it("D1 がもうあれば、デプロイの前にマイグレーションを当てる", () => {
    const shell = fake([[{ uuid: "id-1", name: "meep" }]]);
    deploy(shell, "meep", secretsFile);
    expect(changes(shell.ran)).toEqual([BUILD, "cf d1 migrations apply id-1", DEPLOY]);
  });

  it("D1 がまだなければ、デプロイで作ってから当てる", () => {
    const shell = fake([[], [{ uuid: "id-2", name: "meep" }]]);
    deploy(shell, "meep", secretsFile);
    expect(changes(shell.ran)).toEqual([BUILD, DEPLOY, "cf d1 migrations apply id-2"]);
  });

  it("名前の一部だけが合う D1 は、使わない", () => {
    const shell = fake([[{ uuid: "other", name: "meep-work" }], [{ uuid: "id-3", name: "meep" }]]);
    deploy(shell, "meep", secretsFile);
    expect(changes(shell.ran)).toEqual([BUILD, DEPLOY, "cf d1 migrations apply id-3"]);
  });

  it("マイグレーションを当てられなければ、デプロイしない(新しい版が、そろわない表で動き出さないように)", () => {
    const shell = fake([[{ uuid: "id-1", name: "meep" }]], ["cf d1 migrations apply id-1"]);
    expect(() => deploy(shell, "meep", secretsFile)).toThrow("cf d1 migrations apply id-1");
    expect(changes(shell.ran)).toEqual([BUILD, "cf d1 migrations apply id-1"]);
  });

  it("どのリリースかが分からなければ、何も変えずに止める", () => {
    const shell = fake([[{ uuid: "id-1", name: "meep" }]], [RELEASE]);
    expect(() => deploy(shell, "meep", secretsFile)).toThrow(RELEASE);
    expect(changes(shell.ran)).toEqual([]);
  });

  it("秘密の値のファイルがなければ、何も動かさずに止める(ビルドとマイグレーションの後で止まらないように)", () => {
    const shell = fake([[{ uuid: "id-1", name: "meep" }]]);
    expect(() => deploy(shell, "meep", join(dir, "missing"))).toThrow("missing was not found");
    expect(shell.ran).toEqual([]);
  });

  it.each([
    ["終われば", true],
    ["落ちても", false],
  ])("秘密の値を、書いたとおりに JSON で渡し、デプロイが%s消す", (_, succeeds) => {
    const shell = fake([[{ uuid: "id-1", name: "meep" }]]);
    const handed: { path: string; text: string }[] = [];
    const run = (command: string, args: string[]) => {
      if (args[0] !== "deploy") return shell.run(command, args);
      const path = args.at(-1)!;
      handed.push({ path, text: readFileSync(path, "utf8") });
      return succeeds;
    };
    const deploying = () => deploy({ ...shell, run }, "meep", secretsFile);
    if (succeeds) deploying();
    else expect(deploying).toThrow("cf deploy");
    expect(handed.map(({ text }) => JSON.parse(text))).toEqual([
      { PASSPHRASE: "my$ecret horse", API_TOKEN: "made-up" },
    ]);
    expect(existsSync(dirname(handed[0]!.path))).toBe(false);
  });

  it("デプロイの後も D1 が見つからなければ、止める", () => {
    const shell = fake([[], []]);
    expect(() => deploy(shell, "meep", secretsFile)).toThrow('"meep"');
    expect(changes(shell.ran)).toEqual([BUILD, DEPLOY]);
  });
});

describe("main", () => {
  it("読んだ名前の D1 を探し、今のフォルダの .dev.vars.production を使って、デプロイする", async () => {
    const cwd = process.cwd();
    process.chdir(dir);
    onTestFinished(() => process.chdir(cwd));
    const list = "cf d1 list --name memo-test --quiet";
    const shell = fakeShell([], {
      [RELEASE]: "v0.2.0",
      [list]: JSON.stringify([{ uuid: "id-9", name: "memo-test" }]),
    });
    expect(await main([], shell, async () => "memo-test")).toBe(0);
    expect(withoutPath(shell.ran)).toEqual([
      RELEASE,
      BUILD,
      list,
      "cf d1 migrations apply id-9",
      DEPLOY,
    ]);
  });

  it("デプロイが落ちれば、理由を出して 1 で終わる", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fakeShell([BUILD]);
    expect(await main([], shell, async () => "memo-test", secretsFile)).toBe(1);
    expect(console.error).toHaveBeenCalledWith(`Failed: ${BUILD}`);
  });

  it.each([[["production"]], [["--force"]]])(
    "引数が %j なら、名前も読まずに、使い方を出して 2 で終わる",
    async (args) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const shell = fakeShell([]);
      const loadName = vi.fn(async () => "memo-test");
      expect(await main(args, shell, loadName)).toBe(2);
      expect(shell.ran).toEqual([]);
      expect(loadName).not.toHaveBeenCalled();
      expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: npm run deploy"));
    },
  );
});
