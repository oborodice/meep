import { isClosed } from "#shared/db";
import { setWriteFailed, setWriting } from "./edit-locks";

// 書けなかった保存は、この時間を置いて書き直す。容量の不足等が続く間、失敗の記録と知らせを、頻繁に繰り返さないように
export const RETRY_DELAY_MS = 5_000;

// 書き込んでいる最中・書き直しを待っている書き込みの印(ID ごとに、最後に始めたもの)
const latest = new Map<string, symbol>();
const retries = new Map<string, ReturnType<typeof setTimeout>>();

function finish(id: string): void {
  latest.delete(id);
  setWriteFailed(id, false);
}

// 端末への書き込み(カテゴリの保存・削除、メモの完全な削除、カードの長すぎる本文を残すこと、書きかけの保存・削除)を始め、書けなかったら、少し置いて書き直す。
// 書けないままだと、読み込み直すと元に戻るため。
// 書き直しを待つ間は、端末に保存できなかった知らせを出したままにし、サインアウトの待ちに数え、待ちきれなければ書けていないものとして数える(edit-locks.ts)。
// write は、書き込みを始め、書けたかで解決する。書き直すときも呼び直すため、その間に書くものがなくなったら
// (消し直す前に、ほかで戻された等)、undefined を返す。
// 同じ ID で始め直すと、前の書き込みの書き直しはやめる(後の書き込みが、今の状態を書くため)
export function writeWithRetry(id: string, write: () => Promise<boolean> | undefined): void {
  clearRetryTimer(id);
  // ロックは、書き始めるまで外さない(一度外すと、持ち直すまでに、サインアウトが排他で取れてしまう)
  const writing = write();
  if (!writing) {
    cancelRetry(id);
    return;
  }
  const mark = Symbol();
  latest.set(id, mark);
  setWriting(true);
  void writing.then((written) => {
    if (latest.get(id) !== mark) return;
    // 接続を閉じた後(新しい版・サインアウトに譲った)は、書き込みが全て失敗するため、書き直さない
    // (書き直し続けると、ロックを持ったままになり、ほかのタブのサインアウトが、待ちきれずに終わる)
    if (written || isClosed()) finish(id);
    else {
      setWriteFailed(id, true);
      retries.set(
        id,
        setTimeout(() => writeWithRetry(id, write), RETRY_DELAY_MS),
      );
    }
    setWriting(latest.size > 0);
  });
}

function clearRetryTimer(id: string): void {
  clearTimeout(retries.get(id));
  retries.delete(id);
}

// 書き込みの結果を待たず、書き直しもしない(ほかで同じものが書かれた・消された等で、もう要らないとき)
export function cancelRetry(id: string): void {
  clearRetryTimer(id);
  finish(id);
  setWriting(latest.size > 0);
}
