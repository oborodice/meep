import type { Memo } from "#shared/memo";

// あるメモから外した画像(ids。外した順)
export type RemovedFrom = { readonly memoId: string; readonly ids: readonly string[] };
// 隠している画像の控えの置き場所。外したときに、すぐ localStorage に書く。名前を変えると、前の名前の控えは読まれず、読み込み直す前に外した画像が戻る。
// タブで分けない。外した数秒のうちに、ほかのタブを開くと、そのタブが先に外し、元に戻せなくなる。2つのタブで続けて外すと、後の控えだけが残る
const NOTE_KEY = "meep:removed-images";

// カードで外して、まだ本当には外していない画像。一度に1つのメモの分だけを覚える(続けて外したものは、まとめて元に戻す)。
// メモからは外さず、画面のメモから隠すだけにする(まだ送っていない画像も端末に残り、並びも、ほかの端末のメモも、変わらないため)。
// 本当に外すのは memos.svelte.ts。取り消しを出し終えた後(offered が空)も、外すとメモが空になる間は、隠したままになる。
// 読み込み直した・閉じたときのために、控えを残す。次に読み込んだページが、続きから隠し(resume)、サーバの変更を受け取った後に外す
export class RemovedImages {
  #memoId = $state<string | null>(null);
  // 隠している画像の ID(外した順)
  #ids = $state.raw<readonly string[]>([]);
  // そのうち、取り消しを出しているもの(前に外して、もう元に戻せないものは入らない)
  #offered = $state.raw<readonly string[]>([]);
  #timer: ReturnType<typeof setTimeout> | undefined;
  #undoMs: number;
  #onexpire: () => void;

  // undoMs: 取り消しを出す時間。onexpire: その時間が過ぎたとき
  constructor(undoMs: number, onexpire: () => void) {
    this.#undoMs = undoMs;
    this.#onexpire = onexpire;
  }

  // どのメモの画像か(なければ null)
  get memoId(): string | null {
    return this.#memoId;
  }

  // 取り消しを出している間の、外した画像の ID(出していなければ空)
  get offered(): readonly string[] {
    return this.#offered;
  }

  // 隠している画像の ID。隠すものが変わるたびに、別の配列になる(待つ前と同じものを隠しているかを、比べて確かめられるように)
  get hidden(): readonly string[] {
    return this.#ids;
  }

  // もう元に戻せない画像を除いた、メモの画像
  restorable(memo: Memo): Memo["images"] {
    if (memo.id !== this.#memoId) return memo.images;
    return memo.images.filter(({ id }) => !this.#ids.includes(id) || this.#offered.includes(id));
  }

  // 画面に出すメモ(外した画像を除いたもの)
  visible(memo: Memo): Memo {
    if (memo.id !== this.#memoId) return memo;
    return { ...memo, images: memo.images.filter(({ id }) => !this.#ids.includes(id)) };
  }

  add(memoId: string, imageId: string): void {
    const same = this.#memoId === memoId;
    this.#ids = [...(same ? this.#ids : []), imageId];
    this.#offered = [...(same ? this.#offered : []), imageId];
    this.#memoId = memoId;
    writeNote({ memoId, ids: this.#ids });
    this.release();
  }

  // メモ(memo)にもうない画像を忘れる
  forgetLost(memo: Memo): void {
    if (memo.id !== this.#memoId) return;
    const left = (ids: readonly string[]) =>
      ids.filter((id) => memo.images.some((image) => image.id === id));
    const hidden = left(this.#ids);
    if (hidden.length === 0) return this.clear();
    // 変わらないなら、そのままにする(知らせを出し直さないように)
    if (hidden.length === this.#ids.length) return;
    this.#ids = hidden;
    this.#offered = left(this.#offered);
    // 知らせを出し直すため、時間も数え直す(マウスを乗せて止めていたまま、離れた知らせが来ないことがある)
    this.release();
  }

  // 取り消しを出している画像を元に戻す
  undo(): void {
    const left = this.#ids.filter((id) => !this.#offered.includes(id));
    if (this.#memoId === null || left.length === 0) return this.clear();
    this.endOffer();
    this.#ids = left;
    writeNote({ memoId: this.#memoId, ids: left });
  }

  // 隠していた画像を、全て戻した・戻すものがなくなった
  clear(): void {
    const id = this.#memoId;
    this.stopHiding();
    if (id !== null) this.dropNote(id);
  }

  // 取り消しを出し終える。隠したままにする
  endOffer(): void {
    clearTimeout(this.#timer);
    this.#offered = [];
  }

  // 隠すのをやめる。控えは残す(本当に外すときは、呼ぶ側がメモから外し、端末に書き終えたら dropNote を呼ぶ)
  stopHiding(): void {
    this.endOffer();
    this.#memoId = null;
    this.#ids = [];
  }

  // そのメモの画像を、端末に書き終えた。その間に続けて外していれば、控えはその画像のもの。ほかのメモの控えにも触らない(ほかのタブのもののこともある)
  dropNote(memoId: string): void {
    if (this.#memoId !== memoId && readNote()?.memoId === memoId) writeNote(null);
  }

  // 前に読み込んだページが残した控え(なければ null)
  get note(): RemovedFrom | null {
    return readNote();
  }

  // 控えの画像を、取り消しを出さずに、続きから隠す
  resume({ memoId, ids }: RemovedFrom): void {
    this.#memoId = memoId;
    this.#ids = ids;
  }

  // 取り消しを、消えるまでの時間を止めて出したままにする
  hold(): void {
    clearTimeout(this.#timer);
  }

  // 止めていた時間を、初めから数え直す
  release(): void {
    clearTimeout(this.#timer);
    if (this.#offered.length === 0) return;
    this.#timer = setTimeout(() => {
      this.#offered = [];
      this.#onexpire();
    }, this.#undoMs);
  }
}

// ブラウザが保存を止めていると投げる。控えがなくても外せるが、外す前に閉じる・読み込み直すと、画像が戻る
function writeNote(note: RemovedFrom | null): void {
  try {
    if (note) localStorage.setItem(NOTE_KEY, JSON.stringify(note));
    else localStorage.removeItem(NOTE_KEY);
  } catch {
    return;
  }
}

function readNote(): RemovedFrom | null {
  try {
    return JSON.parse(localStorage.getItem(NOTE_KEY) ?? "null") as RemovedFrom | null;
  } catch {
    return null;
  }
}
