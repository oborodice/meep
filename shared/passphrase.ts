// パスフレーズの長さの上限。サーバはこれを超えるパスフレーズを、照合せずに断る
export const PASSPHRASE_MAX_LENGTH = 1000;

// 上限を超えるか。サーバ・画面・デプロイの前の確かめの、どれもこの関数で決める。
// 食い違うと、誰もサインインできない値をデプロイできてしまうため。
// 長さは、コードポイントの数で数える(「😀」は1。JS の length では2)。length で数えると、今のパスフレーズでサインインできなくなる人がいうる
export function isPassphraseTooLong(passphrase: string): boolean {
  return [...passphrase].length > PASSPHRASE_MAX_LENGTH;
}
