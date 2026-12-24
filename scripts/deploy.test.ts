import { describe, expect, it, vi } from "vitest";
import { deploy, main } from "./deploy.ts";
import { fakeShell } from "./test/fake-shell.ts";

const BUILD = "npm run build";
const RELEASE = "git describe --tags --always";
const DEPLOY =
  "cf deploy --prebuilt --mode production --secrets-file .dev.vars.production --tag v0.2.0";
const LIST = "cf d1 list --name meep --quiet";

// cf d1 list が返す D1 を、呼ばれた回ごとに渡す。fails のコマンドは失敗する
const fake = (lists: { uuid: string; name: string }[][], fails: string[] = []) =>
  fakeShell(fails, { [RELEASE]: "v0.2.0", [LIST]: lists.map((list) => JSON.stringify(list)) });
// 動かしたコマンドのうち、版と D1 を調べるもの以外
const changes = (ran: string[]) => ran.filter((line) => line !== RELEASE && line !== LIST);

describe("デプロイ", () => {
  it("D1 がもうあれば、デプロイの前にマイグレーションを当てる", () => {
    const shell = fake([[{ uuid: "id-1", name: "meep" }]]);
    deploy(shell, "meep");
    expect(changes(shell.ran)).toEqual([BUILD, "cf d1 migrations apply id-1", DEPLOY]);
  });

  it("D1 がまだなければ、デプロイで作ってから当てる", () => {
    const shell = fake([[], [{ uuid: "id-2", name: "meep" }]]);
    deploy(shell, "meep");
    expect(changes(shell.ran)).toEqual([BUILD, DEPLOY, "cf d1 migrations apply id-2"]);
  });

  it("名前の一部だけが合う D1 は、使わない", () => {
    const shell = fake([[{ uuid: "other", name: "meep-work" }], [{ uuid: "id-3", name: "meep" }]]);
    deploy(shell, "meep");
    expect(changes(shell.ran)).toEqual([BUILD, DEPLOY, "cf d1 migrations apply id-3"]);
  });

  it("マイグレーションを当てられなければ、デプロイしない(新しい版が、そろわない表で動き出さないように)", () => {
    const shell = fake([[{ uuid: "id-1", name: "meep" }]], ["cf d1 migrations apply id-1"]);
    expect(() => deploy(shell, "meep")).toThrow("cf d1 migrations apply id-1");
    expect(changes(shell.ran)).toEqual([BUILD, "cf d1 migrations apply id-1"]);
  });

  it("どのリリースかが分からなければ、何も変えずに止める", () => {
    const shell = fake([[{ uuid: "id-1", name: "meep" }]], [RELEASE]);
    expect(() => deploy(shell, "meep")).toThrow(RELEASE);
    expect(changes(shell.ran)).toEqual([]);
  });

  it("デプロイの後も D1 が見つからなければ、止める", () => {
    const shell = fake([[], []]);
    expect(() => deploy(shell, "meep")).toThrow('"meep"');
    expect(changes(shell.ran)).toEqual([BUILD, DEPLOY]);
  });
});

describe("main", () => {
  it("読んだ名前の D1 を探して、デプロイする", async () => {
    const list = "cf d1 list --name memo-test --quiet";
    const shell = fakeShell([], {
      [RELEASE]: "v0.2.0",
      [list]: JSON.stringify([{ uuid: "id-9", name: "memo-test" }]),
    });
    expect(await main([], shell, async () => "memo-test")).toBe(0);
    expect(shell.ran).toEqual([RELEASE, BUILD, list, "cf d1 migrations apply id-9", DEPLOY]);
  });

  it("デプロイが落ちれば、理由を出して 1 で終わる", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fakeShell([BUILD]);
    expect(await main([], shell, async () => "memo-test")).toBe(1);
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
