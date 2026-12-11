// 本文の欄に貼り付けた画像を、メモに付ける(書く欄とカードで使う)

// 貼り付けた中身から、添付する画像のファイルを取り出す。
// 文字も入っていれば(Excel・Word 等からのコピーは、文字と一緒にその見た目の画像も入る)、文字を貼るのに任せて何も返さない。
// 画像でないファイルは拾わない
export function pastedImages(data: DataTransfer | null): File[] {
  if (!data || data.types.includes("text/plain")) return [];
  return [...data.files].filter((file) => file.type.startsWith("image/"));
}

// 本文の欄の onpaste に渡す。画像があれば、いつもの貼り付けを止めて onpick に渡す。なければ、いつもどおり貼る
export function onImagePaste(onpick: (files: File[]) => void): (e: ClipboardEvent) => void {
  return (e) => {
    const files = pastedImages(e.clipboardData);
    if (files.length === 0) return;
    e.preventDefault();
    onpick(files);
  };
}
