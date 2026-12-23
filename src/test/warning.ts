import TriangleIcon from "@lucide/svelte/icons/triangle-exclamation-point";
import { drawingOf } from "./drawing";

// 赤の知らせの文の前に置く、注意の印。element の最初の子が印なら、それを返す(なければ null)
export function leadingWarning(element: Element): SVGSVGElement | null {
  const first = element.firstElementChild;
  return first instanceof SVGSVGElement && first.innerHTML === drawingOf(TriangleIcon)
    ? first
    : null;
}
