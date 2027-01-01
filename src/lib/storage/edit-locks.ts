import { heldIds, holdShared } from "./shared-locks";

// 編集を書き終えるのを待ちきれず、やめたことを表す(ほかのタブの編集か、添付している途中の画像。画像は、このタブのものもある)
export class EditsHeldUpError extends Error {
  constructor() {
    super("Edits took too long to finish");
    this.name = "EditsHeldUpError";
  }
}

// サインアウトが、編集を書き終えるのを待つ長さ。過ぎたら、待つのをやめて伝える(waitForEditsInAllTabs)
export const SIGN_OUT_WAIT_MS = 10_000;

// 保存を待っている・書き込んでいる最中の編集があるタブが、共有で持つロック。サインアウトは排他で取り、
// 全てのタブの編集が端末に書き終わるのを待つ(waitForEditsInAllTabs)。知らせで頼んで返事を待つのでは、
// タブがいくつあるか分からず、時間で区切るしかないため、ロックにする
const EDITS_LOCK = "meep-pending-edits";
// 書けずに書き直しを待っている書き込みがあるメモ・カテゴリ・書きかけが、ID ごとに共有で持つロック(名前の後ろに ID を付ける)。
// サインアウトが待ちきれないときに、全てのタブの分を数えるため(ロックは、どのタブが持っているものも一覧で読める)。
// これらの ID は重ならず(書きかけは、追加するとその ID のメモになる)、サインアウトは、どれも送れていないものとして同じに数えるため、名前を分けない
const FAILED_WRITE_LOCK = "meep-failed-write:";

// 持っている共有のロックと、外す関数(持ち手ごと)
const held = new Map<string, () => void>();

// on の間、ロックを共有で持つ。続けて同じ値で呼んでも、持ち直さない。
// 持ち手(holder)を分けると、同じロックをこのタブで別々に持ち、別々に外せる
function holdSharedLock(name: string, on: boolean, holder = name): void {
  const release = held.get(holder);
  if (on && !release) {
    held.set(holder, holdShared(name));
  } else if (!on && release) {
    release();
    held.delete(holder);
  }
}

// このタブに、保存を待っている・書き込んでいる最中の編集があるか
export function setEditing(busy: boolean): void {
  holdSharedLock(EDITS_LOCK, busy);
}

// このタブに、書き込んでいる最中・書き直しを待っている、メモの編集のほかの書き込み(retry-write.ts)があるか。
// メモの編集(setEditing)とは別に持つ(片方が終わって外したときに、もう片方の分まで外さないように)
export function setWriting(busy: boolean): void {
  holdSharedLock(EDITS_LOCK, busy, `${EDITS_LOCK}:writes`);
}

// このタブに、添付している途中の画像があるか(付けるのも編集のため、サインアウトを待たせる。縮め終えると、書きかけ・メモに書き込む)
export function setAttaching(busy: boolean): void {
  holdSharedLock(EDITS_LOCK, busy, `${EDITS_LOCK}:attaching`);
}

// このタブの、書けずに書き直しを待っている書き込みがあるかを知らせる先(端末に保存できなかった知らせ。sync.ts)
const failedWritesListeners: ((failing: boolean) => void)[] = [];
export function onFailedWritesChanged(listener: (failing: boolean) => void): void {
  failedWritesListeners.push(listener);
}

// そのメモ・カテゴリ・書きかけに、書けずに書き直しを待っている書き込みがあるか
export function setWriteFailed(id: string, failed: boolean): void {
  holdSharedLock(FAILED_WRITE_LOCK + id, failed);
  const failing = [...held.keys()].some((name) => name.startsWith(FAILED_WRITE_LOCK));
  for (const listener of failedWritesListeners) listener(failing);
}

// 全てのタブで、書けずに書き直しを待っている書き込みがあるメモ・カテゴリ・書きかけの ID
async function failedWritesInAllTabs(): Promise<string[]> {
  return [...(await heldIds(FAILED_WRITE_LOCK))];
}

// 排他で取ったときに、ほかのタブが共有で持とうとして順番を待っているか
async function editsQueued(): Promise<boolean> {
  const { pending = [] } = await navigator.locks.query();
  return pending.some(({ name, mode }) => name === EDITS_LOCK && mode === "shared");
}

// 全てのタブの編集を書き終えるのを(編集のロックを排他で取れるまで)、ms だけ待つ。取れたら true。
// 待つ間に始まった編集は、ロックを取れるのを待たずに保存へ進む(holdSharedLock)。そのため、取れたときに
// 順番待ちの編集があれば、その分も書き終えるよう、取り直す
async function editsSavedWithin(ms: number): Promise<boolean> {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), ms);
  try {
    let queued = true;
    while (queued)
      queued = await navigator.locks.request(
        EDITS_LOCK,
        { mode: "exclusive", signal: timeout.signal },
        editsQueued,
      );
    return true;
  } catch (error) {
    if (timeout.signal.aborted) return false;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

// 全てのタブで、編集を書き終えるまで待つ。書き終えたら空を返す。
// しばらく待っても、書けずに書き直しを待っている編集があれば(容量の不足等)、待つのをやめて、
// そのメモ・カテゴリ・書きかけの ID を返す(全てのタブの分)。
// 書けていない編集がなく待ちきれないだけなら(ブラウザに止められたタブがある・ほかのタブで打ち続けている・大きな画像を縮めている)、EditsHeldUpError を投げる。
// どちらも、待ち続けると、サインアウトが終わらないため
export async function waitForEditsInAllTabs(): Promise<string[]> {
  if (await editsSavedWithin(SIGN_OUT_WAIT_MS)) return [];
  const failedWrites = await failedWritesInAllTabs();
  if (failedWrites.length === 0) throw new EditsHeldUpError();
  return failedWrites;
}
