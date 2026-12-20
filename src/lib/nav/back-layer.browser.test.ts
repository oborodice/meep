import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { isBackLayerEntry, openBackLayer } from "./back-layer";
import { markHistory } from "../../test/history";
import { quietPeriod } from "../../test/wait";

// 履歴の「戻る」は、本物のブラウザの履歴で確かめる(戻った知らせ popstate は、少し後に届く)

const layers: ReturnType<typeof openBackLayer>[] = [];
let mark: ReturnType<typeof markHistory>;

beforeEach(() => {
  mark = markHistory();
});

function open(onback = vi.fn()) {
  const layer = openBackLayer(onback);
  layers.push(layer);
  return { layer, onback };
}

afterEach(async () => {
  // 残った印を戻す(次のテストに持ち越さない)
  for (const layer of layers.splice(0)) layer.dispose();
  await mark.settled();
});

// 履歴の数(history.length)は、前のテストで戻した先の履歴が切り捨てられて増えないことがあるため、見ない。
// 1つだけ足したことは、「戻る」1回で目印に戻ることで確かめる(下のテスト)
it("開くと、URL を変えずに履歴に印を足す", () => {
  const url = location.href;
  open();
  expect(location.href).toBe(url);
  expect(isBackLayerEntry()).toBe(true);
});

it("「戻る」で印だけを戻し、閉じるように1回知らせる", async () => {
  const { onback } = open();
  history.back();
  await expect.poll(() => onback).toHaveBeenCalledOnce();
  expect(history.state).toEqual(mark.state);
});

it("「戻る」で戻った後に dispose を呼んでも、もう戻らない(前の画面に戻らないように)", async () => {
  const { layer, onback } = open();
  history.back();
  await expect.poll(() => onback).toHaveBeenCalledOnce();
  const back = vi.spyOn(history, "back");
  layer.dispose();
  expect(back).not.toHaveBeenCalled();
});

it("dispose で印を戻し、知らせない。その後の「戻る」も知らせない", async () => {
  const { layer, onback } = open();
  layer.dispose();
  await mark.settled();
  history.pushState(null, "");
  history.back();
  await mark.settled();
  // 知らせが届いた後で見る
  await quietPeriod();
  expect(onback).not.toHaveBeenCalled();
});

it("dispose を2回呼んでも、1回しか戻らない", () => {
  const { layer } = open();
  const back = vi.spyOn(history, "back");
  layer.dispose();
  layer.dispose();
  expect(back).toHaveBeenCalledOnce();
});

it("印が、移った画面に置き換わっていたら(重ねたものから画面を選んだ)、dispose で戻らない(選んだ画面から戻らないように)", async () => {
  const { layer } = open();
  history.replaceState(null, "");
  const back = vi.spyOn(history, "back");
  layer.dispose();
  expect(back).not.toHaveBeenCalled();
  // 選んだ画面の履歴を、テストの終わりに戻り終えたかの目印にする
  mark = markHistory();
});

it("印がなければ、印の上ではない", () => {
  expect(isBackLayerEntry()).toBe(false);
});
