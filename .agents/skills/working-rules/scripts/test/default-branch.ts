// 既定のブランチの調べ方(default-branch.ts)を、使うスクリプトのテストが1つずつ書かないで済むように
const REMEMBERED = "git symbolic-ref refs/remotes/origin/HEAD";

// 既定のブランチを trunk とする、偽のシェルの答え
export const TRUNK = { [REMEMBERED]: "refs/remotes/origin/trunk" };
// 答えを決めていない偽のシェル(既定のブランチは main になる)で、調べるために動くコマンド
export const ASKING = ["git ls-remote --symref origin HEAD", REMEMBERED];
export const isAsking = (command: string): boolean => ASKING.includes(command);
