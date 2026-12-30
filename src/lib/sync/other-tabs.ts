import type { ChangeNotice } from "#shared/change-notice";
import type { AppliedChanges } from "#shared/db";

// 同じブラウザのほかのタブに、このタブでの変更と、このタブがサーバから受け取った変更を知らせる(メモとカテゴリで、知らせの名前を分ける)。
// IndexedDB はタブ同士で共有されるが、一覧はタブごとに持つため、知らせないと揃わず、古い一覧のタブで編集すると上書きしてしまう
// (受け取った番号もタブ同士で共有するため、ほかのタブは同じ変更を自分では受け取らない)。自分が送った知らせは自分には届かない。
// 知らせるのは、端末に書き込み終えた後。受け取ったタブは、行を知らせから取らず、その ID の行を端末から読み直す(read)。
// 知らせが届くまでの間に、受け取ったタブが同じ行をもっと新しく書いていることがあり、送った行のまま出すと、画面が端末より古くなり、
// その上に打つと、書いた内容が消えるため。端末になければ、その後で消されたため、消えたものとして出す。
// ただし、サーバから受け取り終えるまで(hasReceived)は、消えたものとしない(開いている間にサイトのデータを消されると、消していない行もないため)。
// apply は、ほかのタブからの知らせと、サーバから受け取った変更を、このタブの一覧に出す(ほかのタブには知らせない)
export function connectOtherTabs<T extends { id: string }>(
  name: string,
  read: (ids: string[]) => Promise<T[]>,
  hasReceived: () => Promise<boolean>,
  apply: (changes: AppliedChanges<T>) => void,
) {
  const channel = new BroadcastChannel(name);
  // 届いた順に出す。前の知らせで読んだ行を、後の知らせ(削除等)より後に出して、戻さないように
  let applying = Promise.resolve();
  // 前の知らせを出し終えるのを待っている知らせ。待つ間に届いたものは、これに足して1度に出す。ほかのタブでカテゴリを消すと、
  // 中のメモの数だけ続けて届き、そのたびに一覧を作り直すと、件数の2乗の時間がかかるため。
  // まとめても、出るものは変わらない(行は出すときに読み直し、消えたものは戻ることがないため)。
  // 端末を読めなければ、まとめた知らせの行はどれも出ないが、消えたことは、読まなくても分かるため出す
  let waiting: { saved: Set<string>; deleted: Set<string>; shown: Promise<void> } | undefined;
  // まだ出し終えていないもの(ほかのタブからの知らせと、このタブで読み直すもの。まとめたものは1つ)の数
  let unfinished = 0;
  function show({ saved, deleted }: ChangeNotice): Promise<void> {
    if (waiting) {
      for (const id of saved) waiting.saved.add(id);
      for (const id of deleted) waiting.deleted.add(id);
      return waiting.shown;
    }
    unfinished++;
    const notice = { saved: new Set(saved), deleted: new Set(deleted) };
    const shown = applying.then(async () => {
      waiting = undefined;
      let rows: T[] = [];
      let received = false;
      try {
        // 行を読んだ後に確かめると、待つ間にこのタブで書いた行を、読んだ古い行で戻すことがあるため、一緒に読む
        if (notice.saved.size > 0)
          [received, rows] = await Promise.all([hasReceived(), read([...notice.saved])]);
      } catch (error) {
        if (notice.deleted.size > 0) apply({ saved: [], deleted: [...notice.deleted] });
        throw error;
      }
      const found = new Set(rows.map((row) => row.id));
      if (received) for (const id of notice.saved) if (!found.has(id)) notice.deleted.add(id);
      apply({ saved: rows, deleted: [...notice.deleted] });
    });
    waiting = { ...notice, shown };
    // 読めなくても(新しい版に譲った後等)、後の知らせは出す
    applying = shown.catch(() => {}).then(() => void unfinished--);
    return shown;
  }
  channel.addEventListener("message", ({ data }: MessageEvent<ChangeNotice>) => {
    show(data).catch((error: unknown) => console.error(error));
  });

  function notifyEvenIfEmpty(notice: ChangeNotice): void {
    channel.postMessage(notice);
  }

  function notify(notice: ChangeNotice): void {
    if (notice.saved.length === 0 && notice.deleted.length === 0) return;
    notifyEvenIfEmpty(notice);
  }

  return {
    notify,
    // 変更がなくても知らせる(知らせを受けたタブは、空の変更として出す)
    notifyEvenIfEmpty,
    // 端末に書いてから時間のたった変更を、このタブに出す。ほかのタブからの知らせと同じく、端末から読み直して出す
    // (書いた後に、どこかのタブで直していることがあるため)。出し終えたら解決し、読めなければ失敗する
    show,
    // もう届いている知らせ(このタブで読み直しているものも)を出し終えたら task を行う(なければ、その場で行う)。
    // 後から届いた知らせは、もう届いているものにまとめて出すとき(waiting)のほかは、待たない。
    // 一覧が揃ったとするのに使う。受け取った番号は端末で1つのため、ほかのタブが受け取った行は、このタブの受け取りには
    // 入っておらず、知らせから読み終えるまで、一覧に足りない
    // (送るロックの中で知らせてから放すため、このタブが受け取る前にほかのタブが受け取った分は、もう知らせてある。sync.ts)
    afterShowing(task: () => void): void {
      if (unfinished === 0) task();
      else void applying.then(task);
    },
    // 画面の操作によらずに端末の行を変えたとき(takeUpUnsaved)。このタブに出し、ほかのタブにも知らせる
    async showEverywhere(saved: string[]): Promise<void> {
      if (saved.length === 0) return;
      notify({ saved, deleted: [] });
      await show({ saved, deleted: [] });
    },
    // 端末に書き込み終えたら知らせる。書けなかったら知らせない(知らせを受けたタブは、端末にない行を消えたものとして
    // 画面から外すため、端末に残っているものが消えて見える)
    notifyIfWritten(writing: Promise<boolean>, notice: ChangeNotice): Promise<boolean> {
      return writing.then((written) => {
        if (written) notify(notice);
        return written;
      });
    },
    // サーバから受け取った変更(端末には保存済み)を、このタブに出し、ほかのタブにも知らせる。
    // このタブには、受け取りで書いた行のまま出す(重なったこのタブの保存は、メモでは、書き込んでいる最中の印が守る)
    received(changes: AppliedChanges<T>): void {
      apply(changes);
      notify({ saved: changes.saved.map((row) => row.id), deleted: changes.deleted });
    },
  };
}
