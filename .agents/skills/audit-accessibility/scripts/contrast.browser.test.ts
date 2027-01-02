import { afterAll, beforeAll, expect, it } from "vitest";
import type { Page } from "playwright";
import { openSmallPage } from "../../audit/scripts/test/small-page.ts";
import { newWatchedDevice } from "./accessibility.ts";
import { contrast, contrastOnPicture } from "./contrast.ts";

let small: Awaited<ReturnType<typeof openSmallPage>>;
let tab: Page;
beforeAll(async () => {
  small = await openSmallPage(newWatchedDevice);
  tab = small.tab;
});
afterAll(() => small?.close());

const show = (html: string) => small.show(html);

it("コントラスト比を、重なった背景と薄さも入れて測り、低い順に返す", async () => {
  await show(`<p style="color: black; background: white">黒</p>
    <p style="color: transparent">透明</p>
    <p style="color: oklch(0 0 0 / 0)">別の書き方の透明</p>
    <div style="opacity: 0"><button>出ていない</button></div>
    <div style="background: black"><button disabled style="color: rgb(255 255 255 / 0.5); background: none">薄い白</button></div>
    <p style="color: black; background: white; opacity: 0.5">薄い黒</p>`);
  expect(await contrast(tab, "main p, main button")).toEqual([
    "4.00 <p> 薄い黒",
    "5.32 <button> 薄い白 (disabled)",
    "21.00 <p> 黒",
  ]);
});

it("画面の外にあるものは、親の背景と比べる", async () => {
  await show(
    `<div style="margin-top: 3000px; background: black"><p style="color: white">下のほう</p></div>`,
  );
  expect(await contrast(tab, "main p")).toEqual(["21.00 <p> 下のほう"]);
});

it("親でない要素の背景が後ろにあれば、それと比べ、aria-disabled のボタンも、押せないと書く", async () => {
  await show(`<div style="position: relative">
    <div style="position: absolute; inset: 0; background: black"></div>
    <button aria-disabled="true" style="position: relative; color: white; background: none">重ねた</button>
  </div>`);
  expect(await contrast(tab, "main button")).toEqual(["21.00 <button> 重ねた (disabled)"]);
});

it("後ろの背景が押しを下へ通していても、それと比べる", async () => {
  await show(`<div style="position: relative">
    <div style="position: absolute; inset: 0; background: black; pointer-events: none"></div>
    <p style="position: relative; color: white">重ねた</p></div>`);
  expect(await contrast(tab, "main p")).toEqual(["21.00 <p> 重ねた"]);
});

it.each([
  // 白に半分の黒を重ねた灰色(127)と、黒
  ["その物が薄ければ", "", "opacity: 0.5", "5.24 <p> 黒"],
  ["それを囲む物が薄ければ", "opacity: 0.5", "", "5.24 <p> 黒"],
  ["見えないほど薄ければ", "opacity: 0", "", "21.00 <p> 黒"],
])("後ろに重なった背景は、%s、その薄さで塗り重ねて比べる", async (_, group, layer, ratio) => {
  await show(`<div style="position: relative; background: white">
    <div style="position: absolute; inset: 0; pointer-events: none; ${group}">
      <div style="height: 100%; background: black; ${layer}"></div></div>
    <p style="position: relative; color: black">黒</p></div>`);
  expect(await contrast(tab, "main p")).toEqual([ratio]);
});

it("文字の色は、自分の文字を持つ要素とアイコンだけを測る", async () => {
  await show(`<section style="color: red"><p style="color: black">中の文字</p></section>
    <button aria-label="閉じる" style="background: white; color: black"><svg></svg></button>
    <input value=""><input value="打った文字" style="background: white; color: black">`);
  expect(await contrast(tab, "main *")).toEqual([
    "21.00 <p> 中の文字",
    "21.00 <svg> 閉じる",
    "21.00 <input>",
  ]);
});

it("案内の文字は、出ているものだけを、その色で測る", async () => {
  await show(`<style>input::placeholder { color: rgb(0 0 0 / 0.5) }</style>
    <input placeholder="案内" style="background: white">
    <input placeholder="隠れた案内" value="打った文字">`);
  expect(await contrast(tab, "main input", "placeholder")).toEqual([
    '4.00 <input placeholder="案内">',
  ]);
});

it("絵の上の文字は、後ろの一番悪い所と比べる", async () => {
  await show(`<div style="background: linear-gradient(to right, #767676 50%, black 50%); width: 200px">
    <p style="color: white; margin: 0; transition: color 5s">絵の上</p></div>`);
  expect(await contrastOnPicture(tab.getByText("絵の上"))).toBeCloseTo(4.54, 2);
});

it("線は、要素の外の面と比べる", async () => {
  await show(`<button style="border: 2px solid black; background: black">黒い</button>`);
  expect(await contrast(tab, "main button", "borderTopColor")).toEqual(["21.00 <button> 黒い"]);
});

it.each([
  ["borderTopColor", "border"],
  ["outlineColor", "outline"],
] as const)("%s は、線を引いていない要素では測らない", async (property, line) => {
  await show(`<button style="${line}: 2px none black">なし</button>
    <button style="${line}: 0 solid black">太さ0</button>
    <button style="${line}: 2px solid black">あり</button>`);
  expect(await contrast(tab, "main button", property)).toEqual(["21.00 <button> あり"]);
});

it("画面の外にあるものの線も、その要素の薄さを入れて測る", async () => {
  await show(
    `<button style="margin-top: 3000px; opacity: 0.5; border: 2px solid black">薄い</button>`,
  );
  expect(await contrast(tab, "main button", "borderTopColor")).toEqual(["4.00 <button> 薄い"]);
});

it("選んだときの輪は、その色で測る", async () => {
  await show(`<button style="outline: 2px solid black; color: white">選んだ</button>`);
  expect(await contrast(tab, "main button", "outlineColor")).toEqual(["21.00 <button> 選んだ"]);
});
