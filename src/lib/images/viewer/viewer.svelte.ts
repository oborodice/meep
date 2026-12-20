// 大きく見る画像1枚。メモに添付した画像は、画像と付いているメモの ID で読み、付ける前の画像(書く欄)は、縮めた大きい画像をそのまま出す
// (付ける前の画像は、まだ端末にもサーバにも保存していないため)
export type ViewerItem = { readonly memoId: string; readonly id: string } | { readonly blob: Blob };

// 大きく見る画面で、今出している画像の並びと、始めに出す画像。出していなければ null
type Viewing = { readonly items: readonly ViewerItem[]; readonly start: number };

let current = $state<Viewing | null>(null);

// 大きく見る画面を開く・閉じる。画面は1つだけで、アプリの一番外側(ImageViewerHost)が出す。
// カードの中に置かないのは、開いている間に選択がカードの外へ移り(画面へ)、カードの選択が外れるため。
// 並びは開いたときのものを持つ(開いている間に、ほかの端末で外されても、出している画像は変えない)
export const viewer = {
  get current(): Viewing | null {
    return current;
  },
  open(items: readonly ViewerItem[], start: number): void {
    current = { items: [...items], start };
  },
  close(): void {
    current = null;
  },
};
