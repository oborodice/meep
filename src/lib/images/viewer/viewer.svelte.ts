import type { MemoImage } from "#shared/image";

// 大きく見る画面で、今出している画像の並びと、始めに出す画像。出していなければ null
type Viewing = { readonly images: readonly MemoImage[]; readonly start: number };

let current = $state<Viewing | null>(null);

// 大きく見る画面を開く・閉じる。画面は1つだけで、アプリの一番外側(ImageViewerHost)が出す。
// カードの中に置かないのは、開いている間に選択がカードの外へ移り(画面へ)、カードの選択が外れるため。
// 並びは開いたときのものを持つ(開いている間に、ほかの端末で外されても、出している画像は変えない)
export const viewer = {
  get current(): Viewing | null {
    return current;
  },
  open(images: readonly MemoImage[], start: number): void {
    current = { images: [...images], start };
  },
  close(): void {
    current = null;
  },
};
