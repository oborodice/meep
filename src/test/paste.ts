import { dataTransfer } from "./data-transfer";

// 本文の欄に、ファイル(と文字・HTML)を貼り付けた知らせを送る。いつもの貼り付けを止められたかを返す
export function paste(target: Element, files: File[], text?: string, html?: string): boolean {
  const clipboardData = dataTransfer(files, text);
  if (html !== undefined) clipboardData.setData("text/html", html);
  const event = new ClipboardEvent("paste", {
    clipboardData,
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}
