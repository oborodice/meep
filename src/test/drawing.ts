import { mount, unmount } from "svelte";
import type { IconDrawing } from "../lib/ui/Icon.svelte";

// アイコンの絵を、SVG の中身の文字列で返す。画面に出ているアイコン(svg の innerHTML)が、どの絵かを比べるため
export function drawingOf(icon: IconDrawing): string {
  const target = document.createElement("div");
  const drawn = mount(icon, { target });
  const drawing = target.querySelector("svg")!.innerHTML;
  void unmount(drawn);
  return drawing;
}
