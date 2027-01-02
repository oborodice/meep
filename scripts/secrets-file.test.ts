import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readSecrets } from "./secrets-file.ts";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "secrets-file-test-"));
});
afterEach(() => rmSync(dir, { recursive: true }));

const file = () => join(dir, ".dev.vars.production");
function read(text: string): Record<string, string> {
  writeFileSync(file(), text);
  return readSecrets(file());
}
// 合い言葉を、NAME= の後ろに written と書いたファイルから読む
const passphrase = (written: string) =>
  read(`PASSPHRASE=${written}\nAPI_TOKEN='made-up'\n`).PASSPHRASE;

describe("秘密の値の読み取り", () => {
  it.each([
    ["'my$ecret horse'", "my$ecret horse"],
    ["'${HOME} $PATH $1'", "${HOME} $PATH $1"],
    ["'a'b#c'", "a'b#c"],
    ["'a#b'", "a#b"],
    ["'#a b'", "#a b"],
    [`"it's # fine"`, "it's # fine"],
    ["`a'b\"c`", "a'b\"c"],
    ['"a\\nb"', "a\\nb"],
    ["' spaces '", " spaces "],
    ["  'a b'  ", "a b"],
    ["'a b' # it's mine", "a b"],
    ["'a b'# mine", "a b"],
    ["a b", "a b"],
    ["a b  ", "a b"],
    ["a'b", "a'b"],
    ["a b # mine", "a b"],
    ["a b  # mine", "a b"],
    ["a b # mine # more", "a b"],
    ["a b # say 'hi'", "a b"],
    [`"'tis open"`, "'tis open"],
    [`"say 'hi'"`, "say 'hi'"],
  ])("%s は %s と読む", (written, value) => {
    expect(passphrase(written)).toBe(value);
  });

  it.each([
    "'a'#b'",
    "'a b' # say 'hi'",
    "'a b #1 c",
    "a#b",
    "'a'b#c",
    "'a b",
    "'a b\"",
    "'a' b",
    "a b'",
    'a b"',
    "a b`",
    "a b' # mine",
  ])("%s は、どこまでが値か決まらないため、値を見せずに止める", (written) => {
    expect(() => passphrase(written)).toThrow(
      /^Where PASSPHRASE ends in \.dev\.vars\.production isn't clear/,
    );
    expect(() => passphrase(written)).not.toThrow(written);
  });

  it("$ の前に \\ があれば、止める(黙って渡すと、\\ を付けて使えていた人の値が変わる)", () => {
    expect(() => passphrase("'a\\$b'")).toThrow("PASSPHRASE in .dev.vars.production has \\$");
  });

  it("パスフレーズは1000文字まで。1001文字なら、値を見せずに止める(デプロイしても、サインインできないため)", () => {
    expect(passphrase("a".repeat(1000))).toBe("a".repeat(1000));
    const tooLong = "a".repeat(1001);
    expect(() => passphrase(tooLong)).toThrow(
      /^PASSPHRASE in \.dev\.vars\.production is over 1000 characters/,
    );
    expect(() => passphrase(tooLong)).not.toThrow(tooLong);
  });

  it("API_TOKEN の長さには、上限がない", () => {
    const token = "a".repeat(1001);
    expect(read(`PASSPHRASE='a'\nAPI_TOKEN=${token}`).API_TOKEN).toBe(token);
  });

  it.each([
    ["値が空", "PASSPHRASE=''\nAPI_TOKEN='made-up'"],
    ["説明だけ", "PASSPHRASE= # mine\nAPI_TOKEN='made-up'"],
    ["行がない", "# PASSPHRASE='a'\nAPI_TOKEN='made-up'"],
  ])("%sなら、その名前を挙げて止める", (_, text) => {
    expect(() => read(text)).toThrow(".dev.vars.production has no value for PASSPHRASE");
  });

  it("API_TOKEN もなければ止める", () => {
    expect(() => read("PASSPHRASE='a'")).toThrow("has no value for API_TOKEN");
  });

  it("ほかの書き方(export・:・空白・Windows の改行)も読み、同じ名前が2つあれば後のものを使う", () => {
    const text =
      "\uFEFFexport PASSPHRASE = 'a=b: c'\r\nAPI_TOKEN=old\r\nOTHER='x'\r\nAPI_TOKEN: 'new'\r\n";
    expect(read(text)).toEqual({ PASSPHRASE: "a=b: c", API_TOKEN: "new" });
  });

  it("\\r だけの改行でも、行を分ける", () => {
    expect(read("PASSPHRASE='a b'\rAPI_TOKEN='made-up'\r").PASSPHRASE).toBe("a b");
  });

  it("ファイルがあるのに読めなければ、ないとは言わない", () => {
    expect(() => readSecrets(dir)).toThrow("EISDIR");
  });

  it("ファイルがなければ、作り方を伝える", () => {
    expect(() => readSecrets(file())).toThrow("cp .dev.vars.example .dev.vars.production");
  });
});

it.each(["SIGINT", "SIGTERM", "SIGHUP"])(
  "JSON のファイルがある間に %s が届いても、消すまで終わらず、消した後に届けば、すぐに終わる",
  (signal) => {
    const code = `
      import { spawnSync } from "node:child_process";
      import { existsSync } from "node:fs";
      import { withJsonFile } from ${JSON.stringify(new URL("./secrets-file.ts", import.meta.url).href)};
      const stop = () => spawnSync("kill", ["-s", "${signal.slice(3)}", String(process.pid)]);
      let file;
      withJsonFile({}, (path) => {
        file = path;
        stop();
        console.log("while", existsSync(file));
      });
      console.log("after", existsSync(file));
      stop();
      console.log("not stopped");
    `;
    const args = ["--input-type=module", "-e", code];
    const stopped = spawnSync(process.execPath, args, { encoding: "utf8" });
    expect(stopped.stdout).toBe("while true\nafter false\n");
    expect(stopped.signal).toBe(signal);
  },
);

it("見本のファイルを読め、名前は cloudflare.config.ts が求めるものと同じ", async () => {
  // 型は Worker のもので、ここでは確かめられないため、名前を変数で渡す
  const configFile = new URL("../cloudflare.config.ts", import.meta.url).href;
  const { default: config } = await import(/* @vite-ignore */ configFile);
  const { worker } = await config({ mode: "production", isPreview: false });
  const required = Object.entries<{ type: string }>(worker.env)
    .filter(([, { type }]) => type === "secret")
    .map(([name]) => name);
  const example = readSecrets(fileURLToPath(new URL("../.dev.vars.example", import.meta.url)));
  expect(Object.keys(example).toSorted()).toEqual(required.toSorted());
});
