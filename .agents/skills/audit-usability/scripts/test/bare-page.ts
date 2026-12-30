// 画面を測る道具のテストで使う、余白のない小さな画面と、そこに置くボタン
import { openSmallPage } from "../../../audit/scripts/test/small-page.ts";

export async function openBarePage() {
  const small = await openSmallPage();
  return {
    ...small,
    show: (html: string) => small.show(`<style>* { margin: 0; padding: 0 }</style>${html}`),
  };
}

export const button = (text: string, width: number, height: number, style = "") =>
  `<button style="display: block; border: 0; width: ${width}px; height: ${height}px; ${style}">${text}</button>`;
