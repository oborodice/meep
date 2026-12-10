// ファイルを落として画像を付ける(書く欄とカードで使う)。
// 文字やリンクを落としたときは何もしない(ブラウザに任せ、本文の欄に入る)

// ファイルを持って上に来ている間に、落とせる所を囲む点線(書く欄もカードも枠線を持つため、枠の少し外に出す)
export const DROP_OUTLINE = "outline-2 outline-dashed outline-primary outline-offset-2";

// ファイルを持って来ているか(文字やリンクではなく)
function hasFiles(e: DragEvent): boolean {
  return e.dataTransfer?.types.includes("Files") ?? false;
}

// 落とせる所の外にファイルを落としても、ブラウザがそのファイルを開かないようにする
// (開くと、アプリの画面から離れるため)。ページ全体(window)の dragover と drop に渡す
export function preventFileDrop(e: DragEvent): void {
  if (hasFiles(e)) e.preventDefault();
}

// 落とせる所。ファイルを持って上に来ている間は over になり、落としたら ondrop にファイルを全部渡す
// (画像でないファイルも渡し、付けられないと伝える。選んだときと同じ)
export class DropZone {
  #over = $state(false);
  #ondrop: (files: File[]) => void;

  constructor(ondrop: (files: File[]) => void) {
    this.#ondrop = ondrop;
  }

  // ファイルを持って上に来ているか(点線で囲むため)
  get over(): boolean {
    return this.#over;
  }

  // 落とせる所に付ける({@attach})。外すと見張りをやめる
  attach = (element: HTMLElement): (() => void) => {
    // 中の要素に出入りするたびに、入った・出た知らせが届くため、入った数を数え、全部出たら外に出たとみなす
    let depth = 0;

    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth += 1;
      this.#over = true;
    };

    // 落とせることをブラウザに伝える(止めないと、落とせない)
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };

    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) this.#over = false;
    };

    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      this.#over = false;
      this.#ondrop([...e.dataTransfer!.files]);
    };

    element.addEventListener("dragenter", enter);
    element.addEventListener("dragover", over);
    element.addEventListener("dragleave", leave);
    element.addEventListener("drop", drop);
    return () => {
      element.removeEventListener("dragenter", enter);
      element.removeEventListener("dragover", over);
      element.removeEventListener("dragleave", leave);
      element.removeEventListener("drop", drop);
      this.#over = false;
    };
  };
}
