// 貼り付け・ドラッグで受け渡す中身(ファイルと、あれば文字)を、本物のブラウザの DataTransfer で作る
export function dataTransfer(files: File[], text?: string): DataTransfer {
  const data = new DataTransfer();
  for (const file of files) data.items.add(file);
  if (text !== undefined) data.setData("text/plain", text);
  return data;
}
