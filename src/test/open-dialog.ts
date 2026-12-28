import { onTestFinished } from "vitest";
import { focusStandIn } from "./stand-in";

// モーダルの dialog(確かめの画面・大きく見る画面の代わり)をページに足して開く。閉じると、代わりのボタンに選択が戻る。テストの終わりに消す
export function openDialog(): HTMLDialogElement {
  focusStandIn();
  const dialog = document.body.appendChild(document.createElement("dialog"));
  onTestFinished(() => dialog.remove());
  dialog.append(document.createElement("button"));
  dialog.showModal();
  return dialog;
}
