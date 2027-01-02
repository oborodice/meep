import { realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { realShell } from "./shell.ts";

// 本物のコマンドの代わりに、中身(code)を渡した Node.js を動かす
const node = (code: string): [string, string[]] => ["node", ["-e", code]];

describe("本物のシェル(realShell)", () => {
  it.each([
    [0, true],
    [1, false],
  ])(
    "終わりの番号が %i のコマンドは、run・succeeds・attempt が、成功したかを %s と返す",
    (code, succeeded) => {
      const command = node(`process.exit(${code})`);
      expect(realShell.run(...command)).toBe(succeeded);
      expect(realShell.succeeds(...command)).toBe(succeeded);
      expect(realShell.attempt(...command)).toMatchObject({ succeeded, stopped: false });
    },
  );

  it("attempt は、出力とエラーの出力をつなげて返す", () => {
    const { output } = realShell.attempt(...node('console.log("出力"); console.error("エラー")'));
    expect(output).toMatch(/出力\n[^]*エラー\n/);
  });

  it("attempt は、シグナルで止められたら、成功とせず、止められたと返す", () => {
    const command = node('process.kill(process.pid, "SIGINT"); setTimeout(() => {}, 10_000)');
    expect(realShell.attempt(...command)).toMatchObject({ succeeded: false, stopped: true });
  });

  it("read・attempt・run は、場所を渡せば、そこで動かす", () => {
    const elsewhere = realpathSync(tmpdir());
    const command = node("console.log(process.cwd())");
    expect(realShell.read(...command, elsewhere)).toBe(elsewhere);
    expect(realShell.attempt(...command, elsewhere).output).toContain(`${elsewhere}\n`);
    const isThere = node(`process.exit(process.cwd() === ${JSON.stringify(elsewhere)} ? 0 : 1)`);
    expect(realShell.run(...isThere, elsewhere)).toBe(true);
    expect(realShell.run(...isThere)).toBe(false);
  });

  it("read は、出力を末尾の改行を落として返し、失敗したら、エラーの出力を載せて投げる", () => {
    expect(realShell.read(...node('console.log("出力")'))).toBe("出力");
    // 投げるエラーには、動かしたコマンドも載る。エラーの出力は、それとは別の行に載る
    const failing = node('console.error("理由"); process.exit(1)');
    expect(() => realShell.read(...failing)).toThrow(/^理由$/m);
  });

  it("read と attempt は、上限を過ぎても終わらないコマンドを止め、GitHub が答えなかったことをわけにする", () => {
    // 止めなければ、3秒で成功する。終わらないものにすると、止めない間違いで、テストも終わらない
    const hanging = node("setTimeout(() => {}, 3000)");
    const reason = "GitHub didn't answer within 0.1 seconds: node -e setTimeout";
    expect(() => realShell.read(...hanging, undefined, 100)).toThrow(reason);
    const { succeeded, output } = realShell.attempt(...hanging, undefined, 100);
    expect(succeeded).toBe(false);
    expect(output).toContain(`\n${reason}`);
  });

  it("read は、コマンドがないことを、GitHub が答えなかったこととしない", () => {
    expect(() => realShell.read("no-such-command", [], undefined, 60_000)).toThrow("ENOENT");
  });

  // 何も出ないと、どのコマンドがないのか、呼んだスクリプトも言えない
  it("attempt は、コマンドがなければ、その名前を出力に入れる", () => {
    expect(realShell.attempt("no-such-command", []).output).toContain("no-such-command ENOENT");
  });

  it.each(["CLICOLOR_FORCE", "GH_FORCE_TTY"])(
    "read と attempt は、色を付けさせる %s だけを除いて、環境変数を渡す",
    (name) => {
      onTestFinished(() => void vi.unstubAllEnvs());
      vi.stubEnv(name, "1");
      vi.stubEnv("SHELL_TEST", "値");
      const command = node(`console.log(process.env.${name} + " " + process.env.SHELL_TEST)`);
      expect(realShell.read(...command)).toBe("undefined 値");
      expect(realShell.attempt(...command).output).toBe("undefined 値\n");
    },
  );
});
