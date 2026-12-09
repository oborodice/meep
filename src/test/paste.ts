import { dataTransfer } from "./data-transfer";

// 本文の欄に、ファイル(と文字)を貼り付けた知らせを送る。いつもの貼り付けを止められたかを返す
export function paste(target: Element, files: File[], text?: string): boolean {
  const event = new ClipboardEvent("paste", {
    clipboardData: dataTransfer(files, text),
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}
