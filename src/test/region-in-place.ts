import { onTestFinished } from "vitest";

// 読み上げの囲み(region)と、それを置いた所(place。止めると、狭い画面でメニューを引き出した間の中身の代わりになる)をページに足す。テストの終わりに消す
export function regionInPlace(): { place: HTMLElement; region: HTMLElement } {
  const place = document.body.appendChild(document.createElement("div"));
  onTestFinished(() => place.remove());
  return { place, region: place.appendChild(document.createElement("div")) };
}
