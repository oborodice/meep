import { APP_NAME } from "#shared/app";
import { hasFinePointer } from "../../focus/pointer";

// 画像を端末に保存する。
// マウスが主でない端末(スマホ)では、共有の画面(Web Share)を開く(「画像を保存」で写真のアプリに入れられるように。
// ふつうのダウンロードでは、iPhone のホーム画面のアプリから写真のアプリに入らないため。確かめていない)。
// マウスが主の端末(PC。pointer.ts)・共有の画面でファイルを渡せないブラウザでは、ふつうにダウンロードする
// (PC でも共有の画面を出せるブラウザはあるが、PC ではファイルとして落とすほうが分かりやすいため)。
// 共有の画面を閉じた(やめた)ときは、何もしない
export async function saveImage(blob: Blob, name: string): Promise<void> {
  const file = new File([blob], name, { type: blob.type });
  if (!hasFinePointer() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      // 共有の画面を出せなかった(許可されない等)ときは、ダウンロードに切り替える
      console.error(error);
    }
  }
  download(file);
}

function download(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  // ダウンロードが始まるまで、URL を残しておく(すぐ片付けると、ブラウザによっては落とせない)
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// 保存するファイルの名前。アプリの名前と、保存した日時(端末の時刻)から作る(例: Meep-20261217-140512.webp)。
// 拡張子は画像の形式から決める
export function imageFileName(type: string, now = new Date()): string {
  const pad2 = (value: number) => String(value).padStart(2, "0");
  const date = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`;
  const time = `${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`;
  const extension = type.split("/")[1] ?? "bin";
  return `${APP_NAME}-${date}-${time}.${extension}`;
}
