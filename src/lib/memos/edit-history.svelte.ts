// 本文の欄の、取り消しとやり直し。{@attach history.attach} で本文の欄に付ける。
// 1回の編集の中だけで使う(カードから離れる等で clear を呼ぶと消える。メモの版を残すものではない)。
// ブラウザの取り消し(Ctrl+Z)は使わず、ここで履歴を持つ。ブラウザの履歴は、取り消せるかを外から知れず
// (ボタンを押せなくできない)、ほかの端末からの変更等で値を書き換えると消えるため。Ctrl+Z 等のキーも、この履歴を使う

// 打ったものを、どこで1回分に区切るか: 手が止まってから(ms)。保存を待つ時間と同じ
const PAUSE = 500;
// 覚えておく回数(本文は長いと10万文字のため、限りなく溜めない)
const LIMIT = 100;

// それだけで1回分にする入力(改行・貼り付け・落とす・切り取り)
const ALONE = new Set([
  "insertLineBreak",
  "insertParagraph",
  "insertFromPaste",
  "insertFromDrop",
  "deleteByCut",
]);
// カーソルを動かすキー。動かしたら、そこで区切る
const MOVES = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

type Snapshot = { value: string; start: number; end: number };

export class EditHistory {
  #undo = $state.raw<Snapshot[]>([]);
  #redo = $state.raw<Snapshot[]>([]);
  #textarea: HTMLTextAreaElement | undefined;
  // 今、打っている1回分が続いているか(続いている間は、新しく覚えない)
  #open = false;
  // 今の1回分を、次の入力の後で区切るか(改行・貼り付け等)
  #closeAfter = false;
  #timer: ReturnType<typeof setTimeout> | undefined;
  // 最後に見た本文。ほかから書き換えられたか(ほかの端末からの変更・追加した後に空にした)を見分ける
  #known = "";

  get canUndo(): boolean {
    return this.#undo.length > 0;
  }

  get canRedo(): boolean {
    return this.#redo.length > 0;
  }

  attach = (textarea: HTMLTextAreaElement) => {
    this.#textarea = textarea;
    this.#known = textarea.value;
    const onbeforeinput = (e: InputEvent) => {
      // ブラウザのメニュー等から取り消し・やり直しを頼まれたときも、この履歴を使う
      if (e.inputType === "historyUndo" || e.inputType === "historyRedo") {
        e.preventDefault();
        if (e.inputType === "historyUndo") this.undo();
        else this.redo();
        return;
      }
      if (textarea.value !== this.#known) this.clear();
      const alone = ALONE.has(e.inputType);
      if (alone) this.#close();
      if (!this.#open) {
        this.#push(this.#snapshot());
        this.#redo = [];
        this.#open = true;
      }
      if (alone) this.#closeAfter = true;
    };
    const oninput = () => {
      this.#known = textarea.value;
      clearTimeout(this.#timer);
      if (this.#closeAfter) this.#close();
      else this.#timer = setTimeout(() => this.#close(), PAUSE);
    };
    // 日本語を確定したら区切る。確定の直後に、確定した文字を入れ直すブラウザがある(Safari と聞いている。確かめていない)ため、
    // すぐには区切らず、続けて来る入力を同じ1回分に入れてから区切る
    const oncompositionend = () => {
      clearTimeout(this.#timer);
      this.#timer = setTimeout(() => this.#close());
    };
    const onkeydown = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === "z" || key === "y")) {
        e.preventDefault();
        if (key === "z" && !e.shiftKey) this.undo();
        else this.redo();
        return;
      }
      if (MOVES.has(e.key)) this.#close();
    };
    // 押してカーソルを動かしたら区切る
    const onpointerdown = () => this.#close();
    textarea.addEventListener("beforeinput", onbeforeinput);
    // 本文を受け取る側(bind:value 等)より先に、打った本文を覚える。先に受け取る側が動くと、sync で、
    // ほかからの書き換えと見分けられず、履歴を消してしまうため(同じ要素の上では、捕まえる側が先に動く)
    textarea.addEventListener("input", oninput, true);
    textarea.addEventListener("compositionend", oncompositionend);
    textarea.addEventListener("keydown", onkeydown);
    textarea.addEventListener("pointerdown", onpointerdown);
    return () => {
      this.#close();
      textarea.removeEventListener("beforeinput", onbeforeinput);
      textarea.removeEventListener("input", oninput, true);
      textarea.removeEventListener("compositionend", oncompositionend);
      textarea.removeEventListener("keydown", onkeydown);
      textarea.removeEventListener("pointerdown", onpointerdown);
      this.#textarea = undefined;
    };
  };

  undo(): void {
    this.#close();
    const last = this.#undo.at(-1);
    if (!last) return;
    this.#redo = [...this.#redo, this.#snapshot()];
    this.#undo = this.#undo.slice(0, -1);
    this.#restore(last);
  }

  redo(): void {
    this.#close();
    const last = this.#redo.at(-1);
    if (!last) return;
    this.#push(this.#snapshot());
    this.#redo = this.#redo.slice(0, -1);
    this.#restore(last);
  }

  // 履歴を消す(カードから離れたとき等)
  clear(): void {
    this.#close();
    this.#undo = [];
    this.#redo = [];
  }

  // 本文の今の値を知らせる。ほかから書き換えられていたら(ほかの端末からの変更・追加した後に空にした)、
  // 前の履歴に戻すと、その変更を黙って消すため、履歴を消す。$effect の中で呼ぶ
  sync(value: string): void {
    if (value === this.#known) return;
    this.clear();
    this.#known = value;
  }

  // 覚えておいた本文とカーソルに戻す
  #restore({ value, start, end }: Snapshot): void {
    const textarea = this.#textarea!;
    textarea.value = value;
    textarea.setSelectionRange(start, end);
    this.#known = value;
    // 打ったときと同じく、保存や高さの合わせ直しが動くよう、入力として知らせる
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  }

  #push(s: Snapshot): void {
    this.#undo = [...this.#undo, s].slice(-LIMIT);
  }

  #snapshot(): Snapshot {
    const textarea = this.#textarea!;
    return { value: textarea.value, start: textarea.selectionStart, end: textarea.selectionEnd };
  }

  #close(): void {
    clearTimeout(this.#timer);
    this.#open = false;
    this.#closeAfter = false;
  }
}
