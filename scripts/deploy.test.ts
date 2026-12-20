import { describe, expect, it } from "vitest";
import { deploy, type Shell } from "./deploy.ts";

const BUILD = "npm run build";
const DEPLOY = "cf deploy --prebuilt --mode production --secrets-file .dev.vars.production";

// cf d1 list が返す D1 を、呼ばれた回ごとに渡す偽のシェル。動かしたコマンドを順に覚える
function fakeShell(lists: { uuid: string; name: string }[][]): Shell & { ran: string[] } {
  const ran: string[] = [];
  return {
    ran,
    read: () => JSON.stringify(lists.shift() ?? []),
    run: (command, args) => void ran.push([command, ...args].join(" ")),
  };
}

describe("デプロイ", () => {
  it("D1 がもうあれば、デプロイの前にマイグレーションを当てる", () => {
    const shell = fakeShell([[{ uuid: "id-1", name: "meep" }]]);
    deploy(shell, "meep");
    expect(shell.ran).toEqual([BUILD, "cf d1 migrations apply id-1", DEPLOY]);
  });

  it("D1 がまだなければ、デプロイで作ってから当てる", () => {
    const shell = fakeShell([[], [{ uuid: "id-2", name: "meep" }]]);
    deploy(shell, "meep");
    expect(shell.ran).toEqual([BUILD, DEPLOY, "cf d1 migrations apply id-2"]);
  });

  it("名前の一部だけが合う D1 は、使わない", () => {
    const shell = fakeShell([
      [{ uuid: "other", name: "meep-work" }],
      [{ uuid: "id-3", name: "meep" }],
    ]);
    deploy(shell, "meep");
    expect(shell.ran).toEqual([BUILD, DEPLOY, "cf d1 migrations apply id-3"]);
  });

  it("マイグレーションを当てられなければ、デプロイしない(新しい版が、そろわない表で動き出さないように)", () => {
    const shell = fakeShell([[{ uuid: "id-1", name: "meep" }]]);
    const run = shell.run;
    shell.run = (command, args) => {
      run(command, args);
      if (args[1] === "migrations") throw new Error("failed");
    };
    expect(() => deploy(shell, "meep")).toThrow("failed");
    expect(shell.ran).toEqual([BUILD, "cf d1 migrations apply id-1"]);
  });

  it("デプロイの後も D1 が見つからなければ、止める", () => {
    const shell = fakeShell([[], []]);
    expect(() => deploy(shell, "meep")).toThrow('"meep"');
    expect(shell.ran).toEqual([BUILD, DEPLOY]);
  });
});
