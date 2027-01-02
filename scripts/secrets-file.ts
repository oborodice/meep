// 秘密の値を書いたファイル(.dev.vars.production)から、書いたとおりの値を読み、cf に JSON で渡す。
// そのまま cf に渡すと、cf は値の中の $NAME を置き換え、' と # のある値を途中で切り、シェルに同じ名前の変数があればそちらを使う。
// util.parseEnv も、別の値を変える。そのため自分で読み、値の終わりが1つに決まらなければ、推し量らずに止める
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { PASSPHRASE_MAX_LENGTH, isPassphraseTooLong } from "#shared/passphrase";

// cloudflare.config.ts で bindings.secret() にしている名前。どれも必須
const NAMES = ["PASSPHRASE", "API_TOKEN"] as const;

// NAME= の後ろから、値を読む。どこまでが値かが決まらなければ undefined を返す
function valueOf(written: string): string | undefined {
  const text = written.trim();
  const quote = /^['"`]/.exec(text)?.[0];
  if (quote !== undefined) {
    // 後ろに何もないか、# の説明だけが続く引用符が、値の終わり
    const ends = [...text.matchAll(new RegExp(quote, "g"))]
      .map(({ index }) => index)
      .filter((index) => index > 0 && /^\s*(#|$)/.test(text.slice(index + 1)));
    // 2つ以上なら、どれが終わりかが決まらない。1つもなければ、閉じ忘れか、値の一部として書いた引用符かが決まらない
    return ends.length === 1 ? text.slice(1, ends[0]) : undefined;
  }
  // 囲んでいない値。# の前に空白があれば、そこから説明。引用符で終われば、始めの引用符を忘れたのかもしれない
  const value = text.replace(/(^|\s+)#.*$/, "");
  return /#|['"`]$/.test(value) ? undefined : value;
}

function readSecret(text: string, name: (typeof NAMES)[number], file: string): string {
  // 同じ名前が2つあれば、後のもの(cf と同じ)
  const line = text
    .split(/\r\n?|\n/)
    .findLast((each) => new RegExp(`^\\s*(export\\s+)?${name}\\s*[=:]`).test(each));
  const value = line === undefined ? "" : valueOf(line.slice(line.search(/[=:]/) + 1));
  if (value === undefined) {
    throw new Error(
      `Where ${name} ends in ${file} isn't clear, because of a # or a quote. Put the value between two quotes of a kind that it doesn't contain (', " or \`), with nothing after them`,
    );
  }
  if (value === "") throw new Error(`${file} has no value for ${name}`);
  if (name === "PASSPHRASE" && isPassphraseTooLong(value))
    throw new Error(
      `${name} in ${file} is over ${PASSPHRASE_MAX_LENGTH} characters, too long to sign in with. Choose a shorter one`,
    );
  // 前のリリースでは、cf が \$ を $ にしていた。黙って \ ごと渡すと、\ を付けて使えていた人の値が変わる
  if (value.includes("\\$")) {
    throw new Error(
      `${name} in ${file} has \\$, which earlier releases deployed as $. Write only $, or choose a value without \\$`,
    );
  }
  return value;
}

export function readSecrets(path: string): Record<string, string> {
  const file = basename(path);
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    throw new Error(
      `${file} was not found. Make it as docs/INSTALL.md says under "Deploy": cp .dev.vars.example ${file}, then set PASSPHRASE and API_TOKEN in it`,
      { cause: error },
    );
  }
  return Object.fromEntries(NAMES.map((name) => [name, readSecret(text, name, file)]));
}

const STOPPING = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
const ignore = () => {};

// 値を JSON で書いたファイルを、自分だけが読める一時フォルダに作り、use が終わったら(失敗しても)消す。
// その間だけは、途中で止めても(Ctrl-C、kill、端末を閉じる)終わらない。Ctrl-C は cf にも届いて cf deploy が
// 落ちるので、消した後に止まる。このプロセスだけへの kill は捨てられ、デプロイは終わりまで進む。
// ビルドやマイグレーションの間の kill まで捨てないよう、ファイルがある間だけにする
export function withJsonFile(secrets: Record<string, string>, use: (path: string) => void): void {
  for (const signal of STOPPING) process.on(signal, ignore);
  const dir = mkdtempSync(join(tmpdir(), "meep-secrets-"));
  try {
    const path = join(dir, "secrets.json");
    writeFileSync(path, JSON.stringify(secrets), { mode: 0o600 });
    use(path);
  } finally {
    rmSync(dir, { recursive: true });
    for (const signal of STOPPING) process.off(signal, ignore);
  }
}
