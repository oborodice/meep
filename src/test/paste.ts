// 貼り付けた中身(ファイルと、あれば文字)を作る
export function clipboard(files: File[], text?: string): DataTransfer {
  const data = new DataTransfer();
  for (const file of files) data.items.add(file);
  if (text !== undefined) data.setData("text/plain", text);
  return data;
}

// 本文の欄に、ファイル(と文字)を貼り付けた知らせを送る。いつもの貼り付けを止められたかを返す
export function paste(target: Element, files: File[], text?: string): boolean {
  const event = new ClipboardEvent("paste", {
    clipboardData: clipboard(files, text),
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}
