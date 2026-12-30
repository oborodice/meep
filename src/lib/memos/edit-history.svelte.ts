import { isImeKey } from "../ime";
import { letters } from "./card/memo-name";

// 本文の欄の、取り消しとやり直し。{@attach history.attach} で本文の欄に付ける。
// 1回の編集の中だけで使う(カードから離れる等で clear を呼ぶと消える。メモの版を残すものではない)。
// ブラウザの取り消し(Ctrl+Z)は使わず、ここで履歴を持つ。ブラウザの履歴は、取り消せるかを外から知れず
// (ボタンを押せなくできない)、ほかの端末からの変更等で値を書き換えると消えるため。Ctrl+Z 等のキーも、この履歴を使う

// 打ったものを、どこで1回分に区切るか: 手が止まってから。メモの保存を待つ長さにも使う(memos.svelte.ts の SAVE_DELAY_MS)
export const PAUSE_MS = 500;
// 覚えておく回数(本文は長いと10万文字のため、限りなく溜めない)
const MAX_UNDO_STEPS = 100;

// それだけで1回分にする入力(改行・貼り付け・落とす・切り取り)
const STANDALONE_INPUTS = new Set([
  "insertLineBreak",
  "insertParagraph",
  "insertFromPaste",
  "insertFromDrop",
  "deleteByCut",
]);
// カーソルを動かすキー。動かしたら、そこで区切る
const CARET_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

type Selection = { start: number; end: number };
type Snapshot = Selection & { value: string };

// 打つ前の本文とカーソル、取り消し・やり直しの履歴
type Start = { before: Snapshot; undo: Snapshot[]; redo: Snapshot[] };

// 今、打っている1回分
type Entry = Start & {
  // 最後の入力の後のカーソル
  selection: Selection;
  // 欄の中の文字を、引きずって動かしているか(抜いた後、落とすまで)
  dragging: boolean;
  // 次の入力の後で区切るか(改行・貼り付け等)
  closeAfter: boolean;
  // 日本語を確定して、区切るのを待っているか
  committed: boolean;
};

function withLatest(snapshots: Snapshot[], latest: Snapshot): Snapshot[] {
  return [...snapshots, latest].slice(-MAX_UNDO_STEPS);
}

// 見て1文字に見えるか
function isOneLetter(text: string): boolean {
  return letters.segment(text).containing(0)?.segment === text;
}

export type HistoryStep = "undo" | "redo";

export class EditHistory {
  #undo = $state.raw<Snapshot[]>([]);
  #redo = $state.raw<Snapshot[]>([]);
  #textarea: HTMLTextAreaElement | undefined;
  // 続いている間は、新しく覚えない。区切ると、なくなる
  #entry: Entry | undefined;
  // 最後に変換を始めたとき。変換の途中で区切っても(押した・clear)、変換が続くことがあるため、続きをここからの1回分にする
  // (変換する前の読みを、取り消して戻る所にしないように)
  #compositionStart: Start | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;
  // 最後に見た本文。ほかから書き換えられたか(ほかの端末からの変更・追加した後に空にした)を見分ける
  #known = "";

  // onstep: 取り消した・やり直した後に呼ぶ(ボタン・キー・ブラウザのメニューのどれからでも)。
  // 読み上げ(Announcer.svelte)をここで直接呼ばないのは、memos.svelte.ts がこのファイルを読み込み、画面のない所(Node.js のテスト)でも動くため
  readonly #onstep: (step: HistoryStep) => void;

  constructor(onstep: (step: HistoryStep) => void) {
    this.#onstep = onstep;
  }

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
      if (textarea.value !== this.#known) this.#clearRewritten();
      const alone = STANDALONE_INPUTS.has(e.inputType);
      // 欄の中で文字を引きずって動かすと、抜く・落とすの2つの入力になる。1回で戻せるよう、間では区切らない
      const dropsBack = e.inputType === "insertFromDrop" && this.#entry?.dragging;
      if (alone && !dropsBack) this.#close();
      // 変換中と、確定した文字を入れ直すとき(oncompositionend)は、ブラウザがその文字を選び直すことがあるため、確かめない。
      // 変換については、始まり(compositionstart)で確かめる
      else if (!dropsBack && !e.isComposing && !this.#entry?.committed)
        this.#closeIfSelectionMoved(e.inputType);
      this.#entry ??= this.#newEntry(e.isComposing);
      this.#entry.dragging = e.inputType === "deleteByDrag";
      this.#entry.closeAfter = alone;
    };
    const oninput = (e: InputEvent) => {
      this.#known = textarea.value;
      this.#record();
      clearTimeout(this.#timer);
      if (this.#entry?.closeAfter) this.#close();
      // 変換中は、手が止まっても区切らない(確定で区切る。変換する前の読みには戻さない)
      else if (!e.isComposing)
        this.#timer = setTimeout(() => this.#close(), this.#entry?.committed ? 0 : PAUSE_MS);
    };
    // 確定のキーを押さずに次の文字を打つと、確定のすぐ後(区切るより先)に、次の変換が始まる。そのときは、ここで区切る
    const oncompositionstart = () => {
      if (this.#entry?.committed) this.#close();
      else this.#closeIfSelectionMoved();
      this.#compositionStart = this.#start();
    };
    // 日本語を確定したら区切る。確定の直後に、確定した文字を入れ直すブラウザがあるかもしれない(確かめていない)ため、
    // すぐには区切らず、続けて来る入力を同じ1回分に入れてから区切る
    const oncompositionend = () => {
      if (this.#entry) this.#entry.committed = true;
      clearTimeout(this.#timer);
      this.#timer = setTimeout(() => this.#close());
    };
    const onkeydown = (e: KeyboardEvent) => {
      if (isImeKey(e)) return;
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === "z" || key === "y")) {
        e.preventDefault();
        if (key === "z" && !e.shiftKey) this.undo();
        else this.redo();
        return;
      }
      if (CARET_KEYS.has(e.key)) this.#close();
    };
    // 押してカーソルを動かしたら区切る
    const onpointerdown = () => this.#close();
    const controller = new AbortController();
    const { signal } = controller;
    textarea.addEventListener("beforeinput", onbeforeinput, { signal });
    // 本文を受け取る側(bind:value 等)より先に、打った本文を覚える。先に受け取る側が動くと、sync で、
    // ほかからの書き換えと見分けられず、履歴を消してしまうため(同じ要素の上では、捕まえる側が先に動く)
    textarea.addEventListener("input", oninput, { capture: true, signal });
    textarea.addEventListener("compositionstart", oncompositionstart, { signal });
    textarea.addEventListener("compositionend", oncompositionend, { signal });
    textarea.addEventListener("keydown", onkeydown, { signal });
    textarea.addEventListener("pointerdown", onpointerdown, { signal });
    return () => {
      this.#close();
      controller.abort();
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
    this.#onstep("undo");
  }

  redo(): void {
    this.#close();
    const last = this.#redo.at(-1);
    if (!last) return;
    this.#undo = withLatest(this.#undo, this.#snapshot());
    this.#redo = this.#redo.slice(0, -1);
    this.#restore(last);
    this.#onstep("redo");
  }

  // 履歴を消す(カードから離れたとき等)
  clear(): void {
    this.#close();
    this.#undo = [];
    this.#redo = [];
    if (this.#compositionStart)
      this.#compositionStart = { ...this.#compositionStart, undo: [], redo: [] };
  }

  // 本文の今の値を知らせる。ほかから書き換えられていたら(ほかの端末からの変更・追加した後に空にした)、
  // 前の履歴に戻すと、その変更を黙って消すため、履歴を消す。$effect の中で呼ぶ
  sync(value: string): void {
    if (value === this.#known) return;
    this.#clearRewritten();
    this.#known = value;
  }

  // ほかから書き換えられたときに、履歴を消す。変換を始めたときの本文も、書き換えられる前のもののため、忘れる
  #clearRewritten(): void {
    this.#compositionStart = undefined;
    this.clear();
  }

  // 覚えておいた本文とカーソルに戻す
  #restore({ value, start, end }: Snapshot): void {
    const textarea = this.#textarea!;
    textarea.value = value;
    textarea.setSelectionRange(start, end);
    this.#known = value;
    // 書き換えた後も変換が続くブラウザがあっても、戻す前の本文から続けない
    this.#compositionStart = undefined;
    // 打ったときと同じく、保存や高さの合わせ直しが動くよう、入力として知らせる
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  }

  #start(): Start {
    return { before: this.#snapshot(), undo: this.#undo, redo: this.#redo };
  }

  #newEntry(isComposing: boolean): Entry {
    const start = (isComposing && this.#compositionStart) || this.#start();
    return {
      ...start,
      selection: start.before,
      dragging: false,
      closeAfter: false,
      committed: false,
    };
  }

  // 今の1回分を履歴に入れる。本文が打つ前と同じなら(空の欄で Backspace・変換をやめた等)、履歴も打つ前のままにする
  // (何も戻さない1回を作らず、やり直しも消さないように)
  #record(): void {
    const entry = this.#entry;
    if (!entry) return;
    const { value, start, end } = this.#snapshot();
    const changed = value !== entry.before.value;
    this.#undo = changed ? withLatest(entry.undo, entry.before) : entry.undo;
    this.#redo = changed ? [] : entry.redo;
    entry.selection = { start, end };
  }

  // 最後の入力の後に、ほかの所を選んでいたら区切る(打ってすぐ全部を選んで消しても、打った文字に戻せるように)
  #closeIfSelectionMoved(inputType?: string): void {
    if (!this.#entry) return;
    const { selection } = this.#entry;
    const { value, start, end } = this.#snapshot();
    if (start === selection.start && end === selection.end) return;
    // Android では、キーボードによって、1文字消すたびに、ブラウザがその文字を選んでから消す。続けて消した分は、1回分のままにする
    // (1文字ごとに区切ると、長く消したときに、覚えておく回数を超えて、前の本文に戻せなくなるため)
    const erasesLastLetter =
      inputType === "deleteContentBackward" &&
      end === selection.end &&
      isOneLetter(value.slice(start, end));
    if (!erasesLastLetter) this.#close();
  }

  #snapshot(): Snapshot {
    const textarea = this.#textarea!;
    return { value: textarea.value, start: textarea.selectionStart, end: textarea.selectionEnd };
  }

  #close(): void {
    clearTimeout(this.#timer);
    this.#entry = undefined;
  }
}
