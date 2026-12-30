import { expect, it } from "vitest";
import { signInRefusal } from "./sign-in-refusal.ts";

it("パスフレーズが違うと断られたら、サーバと同じものを渡すか、.dev.vars のない worktree で動かすように言う", () => {
  const message = signInRefusal(401);
  expect(message).toMatch(
    /^Not signed in: 401\. The server has another passphrase\. .*give it to signIn too/,
  );
  expect(message).toContain("in a worktree without that file");
});

it("ビルドが違うと断られたら、画面は読み直すように、画面のないスクリプトには用意し直すコマンドを言う", () => {
  const message = signInRefusal(409);
  expect(message).toMatch(/^Not signed in: 409\. The server runs another build /);
  expect(message).toMatch(
    /Reload a tab .*without a page, make the build named a again: .*prepare\.ts$/,
  );
});

it("失敗が続いて断られたら、.dev.vars のない worktree、待つ秒数、いらないときだけ手元のデータを消すコマンドの順に言う", () => {
  const message = signInRefusal(429, "840");
  expect(message).toMatch(/^Not signed in: 429\. Too many wrong passphrases /);
  expect(message).toMatch(
    /worktree without that file.*wait 840 seconds.*if nobody needs that data, stop every server on it and delete it for good .*prepare\.ts --empty$/,
  );
});

it("ほかの番号で断られたら、番号だけを言う", () => {
  expect(signInRefusal(500)).toBe("Not signed in: 500");
});
