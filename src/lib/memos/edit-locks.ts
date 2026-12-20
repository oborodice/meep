// サインアウトが、編集を書き終えるのを待つ長さ。過ぎても書けていないメモがあれば、待つのをやめて伝える(waitForEditsInAllTabs)
export const SIGN_OUT_WAIT_MS = 10_000;

// 保存を待っている・書き込んでいる最中の編集があるタブが、共有で持つロック。サインアウトは排他で取り、
// 全てのタブの編集が送信待ちに積まれるのを待つ(waitForEditsInAllTabs)。知らせで頼んで返事を待つのでは、
// タブがいくつあるか分からず、時間で区切るしかないため、ロックにする
const EDITS_LOCK = "meep-pending-edits";
// 書けずに書き直しを待っている編集があるメモが、メモごとに共有で持つロック(名前の後ろにメモの ID を付ける)。
// サインアウトが待ちきれないときに、全てのタブの分を数えるため(ロックは、どのタブが持っているものも一覧で読める)
const FAILED_WRITE_LOCK = "meep-failed-write:";

// 持っている共有のロックと、外す関数(ロックの名前ごと)
const held = new Map<string, () => void>();

// on の間、ロックを共有で持つ。続けて同じ値で呼んでも、持ち直さない
function holdSharedLock(name: string, on: boolean): void {
  const release = held.get(name);
  if (on && !release) {
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    void navigator.locks.request(name, { mode: "shared" }, () => released);
    held.set(name, release);
  } else if (!on && release) {
    release();
    held.delete(name);
  }
}

// このタブに、保存を待っている・書き込んでいる最中の編集があるか
export function setEditing(busy: boolean): void {
  holdSharedLock(EDITS_LOCK, busy);
}

// そのメモに、書けずに書き直しを待っている編集があるか
export function setWriteFailed(id: string, failed: boolean): void {
  holdSharedLock(FAILED_WRITE_LOCK + id, failed);
}

// 全てのタブで、書けずに書き直しを待っている編集があるメモの ID
async function failedWritesInAllTabs(): Promise<string[]> {
  const { held = [] } = await navigator.locks.query();
  const ids = held.flatMap(({ name }) =>
    name?.startsWith(FAILED_WRITE_LOCK) ? [name.slice(FAILED_WRITE_LOCK.length)] : [],
  );
  return [...new Set(ids)];
}

// 全てのタブの編集を書き終えるのを(編集のロックを排他で取れるまで)、ms だけ待つ。取れたら true
async function editsSavedWithin(ms: number): Promise<boolean> {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), ms);
  try {
    await navigator.locks.request(
      EDITS_LOCK,
      { mode: "exclusive", signal: timeout.signal },
      () => undefined,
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
// そのメモの ID を返す(全てのタブの分。書けるまで待ち続けると、サインアウトが終わらないため)。
// 書けていない編集がなく、打ち続けている等で待ちきれないだけなら、待ち続ける
export async function waitForEditsInAllTabs(): Promise<string[]> {
  for (;;) {
    if (await editsSavedWithin(SIGN_OUT_WAIT_MS)) return [];
    const failedWrites = await failedWritesInAllTabs();
    if (failedWrites.length > 0) return failedWrites;
  }
}
