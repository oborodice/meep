import { vi } from "vitest";

// モーダルを開くと、開いている popover を、その dialog を中に持つものまで閉じるブラウザ(Chrome 124 まで・Safari 17)をまねる。
// 開いた順を返す。後から開いたものが手前に来る。重なりは elementFromPoint では分からない
// (モーダルの後ろの popover は、手前にあっても当たらない)
export function closePopoversOnShowModal(): Element[] {
  const opened: Element[] = [];
  const { showPopover } = HTMLElement.prototype;
  vi.spyOn(HTMLElement.prototype, "showPopover").mockImplementation(function (this: HTMLElement) {
    opened.push(this);
    showPopover.call(this);
  });
  const { showModal } = HTMLDialogElement.prototype;
  vi.spyOn(HTMLDialogElement.prototype, "showModal").mockImplementation(function (
    this: HTMLDialogElement,
  ) {
    // もう開いている dialog では、何も起きず、手前にも来ない
    if (this.open) return;
    for (const popover of document.querySelectorAll<HTMLElement>(":popover-open"))
      if (popover.popover === "auto") popover.hidePopover();
    opened.push(this);
    showModal.call(this);
  });
  return opened;
}
