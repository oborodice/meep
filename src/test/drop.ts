import { dataTransfer } from "./data-transfer";

// ファイル(と文字)を持って、ドラッグの知らせ(dragenter・dragover・dragleave・drop)を送る。既定の動きを止められたかを返す
export function drag(
  target: EventTarget,
  type: "dragenter" | "dragover" | "dragleave" | "drop",
  files: File[],
  text?: string,
): boolean {
  const event = new DragEvent(type, {
    dataTransfer: dataTransfer(files, text),
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

// ファイルを持って来て、落とす(入る → 上で動かす → 落とす)
export function dropFiles(target: EventTarget, files: File[]): void {
  drag(target, "dragenter", files);
  drag(target, "dragover", files);
  drag(target, "drop", files);
}

// 持って来ている間の印(点線の囲み)が出ているか
export function dropOutlined(element: Element): boolean {
  return getComputedStyle(element).outlineStyle === "dashed";
}
