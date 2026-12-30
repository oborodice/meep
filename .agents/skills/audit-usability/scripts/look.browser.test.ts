import { afterAll, beforeAll, expect, it } from "vitest";
import type { Page } from "playwright";
import { openSmallPage } from "../../audit/scripts/test/small-page.ts";
import {
  contrastBetween,
  coveredText,
  cutText,
  lookChange,
  nearlyAligned,
  smallTargets,
  watchShifts,
} from "./look.ts";

let small: Awaited<ReturnType<typeof openSmallPage>>;
let tab: Page;
beforeAll(async () => {
  small = await openSmallPage();
  tab = small.tab;
});
afterAll(() => small?.close());
const show = (html: string) => small.show(`<style>* { margin: 0; padding: 0 }</style>${html}`);

const button = (text: string, width: number, height: number, style = "") =>
  `<button style="display: block; border: 0; width: ${width}px; height: ${height}px; ${style}">${text}</button>`;

it("押せる範囲の幅か高さが足りないものを、画面の外のものも、大きさと並べて返す", async () => {
  await show(
    button("足りる", 44, 44) +
      button("低い", 60, 30) +
      button("狭い", 30, 60, "margin-top: 3000px"),
  );
  expect(await smallTargets(tab)).toEqual(["<button> 低い: 60 × 30", "<button> 狭い: 30 × 60"]);
});

it("見た目の外まで押せるなら、そこまで数える", async () => {
  await show(`<style>.wide { position: relative } .wide::before { content: ""; position: absolute; inset: -10px }</style>
    <div style="padding: 20px"><button class="wide" style="border: 0; width: 24px; height: 24px"></button></div>`);
  expect(await smallTargets(tab, 44)).toEqual([]);
  expect(await smallTargets(tab, 50)).toEqual(["<button>: 44 × 44"]);
});

it("名札(label)の上も、その欄の押せる範囲に入る", async () => {
  await show(
    `<label style="display: flex; align-items: center; width: 60px; height: 60px"><input type="checkbox" aria-label="選ぶ"></label>`,
  );
  expect(await smallTargets(tab, 44)).toEqual([]);
});

it("リンクの見た目でも、文の中になければ返す。Tab で止まらないものは返さない", async () => {
  const tiny = "display: block; border: 0; width: 20px; height: 20px; font-size: 8px";
  await show(`<p><button class="link" style="${tiny}">開く</button></p>
    <button tabindex="-1" style="${tiny}">裏</button>`);
  expect(await smallTargets(tab)).toEqual(["<button> 開く: 20 × 20"]);
});

it("文の中のリンクと、隠れていて押せないものは、小さくても返さない", async () => {
  await show(`<p>ここで<button class="link" style="border: 0">更新する</button></p>
    <div inert>${button("止めた", 10, 10)}</div>
    <div style="position: relative">${button("隠れた", 10, 10)}
      <i style="position: absolute; inset: 0; background: red"></i></div>`);
  expect(await smallTargets(tab)).toEqual([]);
});

it("ほかの物の下になる文字と、隠している物を返す。画面を送れば見えるものは返さない", async () => {
  await show(`<div style="position: relative"><p>下の文字</p>
      <b aria-label="上の札" style="position: absolute; inset: 0; background: red"></b></div>
    <div style="height: 3000px"></div><p>遠い文字</p>
    <div style="position: relative"><p>遠くの下の文字</p><b style="position: absolute; inset: 0; background: red"></b></div>`);
  expect(await coveredText(tab)).toEqual([
    "下の文字 is under <b> 上の札",
    "遠くの下の文字 is under <b>",
  ]);
});

it("押しを下へ通す物の下になった文字も返す", async () => {
  await show(`<div style="position: relative"><p>下の文字</p>
    <b style="position: absolute; inset: 0; background: red; pointer-events: none">上の札</b></div>`);
  expect(await coveredText(tab)).toEqual(["下の文字 is under <b> 上の札"]);
});

it("囲む物が文字の上に描く面(::after)に隠れた文字も返す", async () => {
  await show(`<style>#over::after { content: ""; position: absolute; inset: 0; background: red }</style>
    <div id="over" style="position: relative"><p>下の文字</p></div>`);
  expect(await coveredText(tab)).toEqual(["下の文字 is under <div> 下の文字"]);
});

it("枠からはみ出しただけの文字は、囲む物の下にあるとみなさない", async () => {
  await show('<p style="width: 20px; white-space: nowrap">はみ出した長い文字</p>');
  expect(await coveredText(tab)).toEqual([]);
});

it("押しを下へ通す透明な物の下の文字は、見えているため返さない", async () => {
  await show(`<div style="position: relative"><p>下の文字</p>
    <b style="position: absolute; inset: 0; pointer-events: none"></b></div>`);
  expect(await coveredText(tab)).toEqual([]);
});

it("初めか終わりだけが隠れた文字も返す", async () => {
  const half = (text: string, side: string) =>
    `<div style="position: relative; width: max-content"><p>${text}</p>
      <b style="position: absolute; top: 0; bottom: 0; ${side}: 0; width: 25%; background: red"></b></div>`;
  await show(half("初めが隠れた文字", "left") + half("終わりが隠れた文字", "right"));
  expect(await coveredText(tab)).toEqual([
    "初めが隠れた文字 is under <b>",
    "終わりが隠れた文字 is under <b>",
  ]);
});

it("囲みに左と上を切られた文字は、残った所だけで、隠れているかを決める", async () => {
  await show(`<div style="position: absolute; left: 100px; top: 100px; width: 100px; height: 60px; overflow: clip">
      <p style="margin: -30px 0 0 -60px; font-size: 40px; line-height: 40px; white-space: nowrap">切られた文字の並び</p></div>
    <b style="position: absolute; left: 0; top: 0; width: 100px; height: 200px; background: red"></b>
    <b style="position: absolute; left: 0; top: 0; width: 300px; height: 100px; background: red"></b>`);
  expect(await coveredText(tab)).toEqual([]);
});

it("同じボタンの中の物に隠れた文字・透明な文字・読み上げだけの文字は、返さない", async () => {
  const over = `<i style="position: absolute; inset: 0; background: red"></i>`;
  await show(`<button style="position: relative"><span>組</span>${over}</button>
    <div style="position: relative"><p style="color: transparent">透明</p>${over}</div>
    <div style="position: relative"><p style="color: oklch(0 0 0 / 0)">別の書き方の透明</p>${over}</div>
    <div style="position: relative; height: 20px"><p style="position: absolute; width: 1px; height: 1px; overflow: hidden">読み上げ</p>${over}</div>`);
  expect(await coveredText(tab)).toEqual([]);
});

it("囲みに切られた文字を、切れた側と、続きの印があるかと並べて返す", async () => {
  const cut = "overflow: hidden; white-space: nowrap; width: 60px";
  await show(`<p style="${cut}; text-overflow: ellipsis">印のある長い文字の並び</p>
    <p style="${cut}">印のない長い文字の並び</p>
    <p style="overflow: hidden; height: 10px; line-height: 20px; text-overflow: ellipsis">低い囲み</p>
    <p style="overflow: hidden; width: 60px; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2">2行で切る長い文字の並び</p>
    <p style="overflow: hidden">収まる文字</p>
    <p style="position: absolute; width: 1px; height: 1px; overflow: hidden">読み上げだけの文字</p>`);
  expect(await cutText(tab)).toEqual([
    "印のある長い文字の並び: cut at the right, with …",
    "印のない長い文字の並び: cut at the right, without a mark",
    "低い囲み: cut at the bottom, without a mark",
    "2行で切る長い文字の並び: cut at the bottom, with …",
  ]);
});

it("切られて見えない所は、二重に数えず、ほかの物の下にあるともみなさない", async () => {
  await show(`<div style="display: flex; width: 100px; overflow: hidden">
      <p style="width: 60px; flex: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">印のある長い文字の並び</p></div>
    <b style="position: absolute; left: 61px; top: 0; width: 200px; height: 40px; background: red"></b>`);
  expect(await cutText(tab)).toEqual(["印のある長い文字の並び: cut at the right, with …"]);
  expect(await coveredText(tab)).toEqual([]);
});

it("操作できなくした所・見えなくした所・外の囲みに切られない固定した所の文字は、返さない", async () => {
  const cut = "overflow: hidden; white-space: nowrap; width: 60px";
  await show(`<p inert style="${cut}">操作できなくした長い文字</p>
    <p style="${cut}; visibility: hidden">見えなくした長い文字</p>
    <div style="${cut}"><p style="position: fixed; top: 100px">画面に固定した長い文字</p></div>`);
  expect(await cutText(tab)).toEqual([]);
});

it("続きの印ごと外の囲みに切られたら、印はないとみなす", async () => {
  await show(`<div style="width: 50px; overflow: hidden">
      <p style="width: 60px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">印のある長い文字の並び</p></div>`);
  expect(await cutText(tab)).toEqual(["印のある長い文字の並び: cut at the right, without a mark"]);
});

it("畳んで見せていない文字は、隠れた文字に数えない", async () => {
  await show(`<div style="height: 0; overflow: hidden"><p>畳んだ文字</p></div>
    <b style="position: absolute; inset: 0; background: red"></b>`);
  expect(await coveredText(tab)).toEqual([]);
});

it("上下に送って見られる囲みの中は、切れているとみなさない", async () => {
  await show(`<div style="overflow-y: auto; height: 30px; line-height: 20px">1<br>2<br>3</div>`);
  expect(await cutText(tab)).toEqual([]);
});

it("欄に入り切らない案内・選んだもの・本文を返す", async () => {
  await show(`<input aria-label="狭い欄" placeholder="とても長い案内の文字" style="width: 50px">
    <input aria-label="広い欄" placeholder="案内" style="width: 200px">
    <select aria-label="選ぶ欄" style="width: 40px; appearance: none"><option value="a">とても長い項目</option></select>
    <textarea aria-label="本文" style="height: 20px; line-height: 20px">1\n2</textarea>`);
  expect(await cutText(tab)).toEqual([
    '<input> 狭い欄: "とても長い案内の文字" is wider than its field',
    '<select> 選ぶ欄: "とても長い項目" is wider than its field',
    "<textarea> 本文: holds more than its height shows",
  ]);
});

it("画面の右にはみ出した文字と、ページの広がりを返す", async () => {
  await show(`<p style="position: absolute; left: 1270px; width: 60px">はみ出す</p>`);
  expect(await cutText(tab)).toEqual([
    "はみ出す: beyond the right edge of the screen",
    "The page is 50px wider than the screen",
  ]);
});

it("並んだ隣どうしのうち、端も真ん中も、わずかにそろわないものだけを返す", async () => {
  const row = (style: string, second: string) =>
    `<div style="display: flex; align-items: flex-start; ${style}">${button("左", 20, 20)}${second}</div>`;
  await show(
    row("", button("ずれ", 20, 20, "margin-top: 3px")) +
      row("", button("上がそろう", 20, 40)) +
      row("align-items: center", button("真ん中がそろう", 20, 26)) +
      row("", button("離れている", 20, 20, "margin-top: 8px")) +
      row("", `<i style="margin-top: 3px"></i>`) +
      row("position: relative", button("浮いた札", 20, 20, "position: absolute; top: 3px")) +
      row("flex-direction: column", button("縦のずれ", 20, 20, "margin-left: 2px")) +
      row("display: grid; grid-auto-flow: column", button("格子のずれ", 20, 20, "margin-top: 1px")),
  );
  expect(await nearlyAligned(tab)).toEqual([
    "<button> 左 and <button> ずれ: 3.0px off",
    "<button> 左 and <button> 縦のずれ: 2.0px off",
    "<button> 左 and <button> 格子のずれ: 1.0px off",
  ]);
});

it("折り返してほかの行に回ったものは、横の隣と比べない", async () => {
  const wrapped = (wrap: string) =>
    `<div style="display: flex; flex-wrap: ${wrap}; width: 30px">${button("1", 20, 2)}${button("2", 20, 2)}</div>`;
  await show(wrapped("wrap") + wrapped("wrap-reverse"));
  expect(await nearlyAligned(tab)).toEqual([]);
});

it("動いた物を、前と後の位置・押したすぐ後かと並べて、1度だけ返す", async () => {
  await show(`<i id="above" style="display: block"></i>${button("押す", 100, 50)}`);
  const shifts = await watchShifts(tab);
  const push = () =>
    tab.evaluate(() => (document.querySelector<HTMLElement>("#above")!.style.height = "40px"));
  await push();
  expect(await shifts()).toEqual(["<button> 押す: 0 0 100 50 -> 0 40 100 50, by itself"]);
  expect(await shifts()).toEqual([]);
  await tab.evaluate(() => {
    document.querySelector("button")!.onclick = () =>
      (document.querySelector<HTMLElement>("#above")!.style.height = "80px");
  });
  await tab.getByRole("button").click();
  expect(await shifts()).toEqual(["<button> 押す: 0 40 100 50 -> 0 80 100 50, just after input"]);
});

it("文字だけが動いたら、それを囲む要素の名前で返す", async () => {
  await show(`<p><i id="before" style="display: inline-block"></i>動く文字</p>`);
  const shifts = await watchShifts(tab);
  await tab.evaluate(() => (document.querySelector<HTMLElement>("#before")!.style.width = "80px"));
  expect(await shifts()).toEqual([expect.stringMatching(/^<p> 動く文字: /)]);
});

it("見た目の変わり方を、変わった画素の割合と、一番変わった所の比で返す", async () => {
  await show(
    `<div style="padding: 6px">${button("", 88, 88, "background: white")}</div><style>button:hover { box-shadow: inset 0 0 0 100px black }</style>`,
  );
  const target = tab.getByRole("button");
  await tab.mouse.move(500, 500);
  // 周りの6pxも撮るため、100 × 100 のうちの 88 × 88
  expect(await lookChange(target, () => target.hover())).toBe(
    "77% of the pixels changed, by up to 21.00:1",
  );
  expect(await lookChange(target, async () => {})).toBe("nothing changed");
});

it("画面の外にあるものは、見える所まで送ってから比べる", async () => {
  await show(`<div style="height: 3000px"></div>${button("", 88, 88, "background: white")}`);
  const target = tab.getByRole("button");
  const blacken = () => target.evaluate((element) => (element.style.background = "black"));
  expect(await lookChange(target, blacken)).toContain("by up to 21.00:1");
});

it("前の移り変わりが終わってから act を行い、その移り変わりも終わってから比べる", async () => {
  await show(button("", 88, 88, "background: white; transition: background 0.3s"));
  const target = tab.getByRole("button");
  const paint = (color: string) =>
    target.evaluate((element, color) => (element.style.background = color), color);
  await tab.screenshot(); // 一度も描いていないと、移り変わらない
  await paint("black");
  expect(await lookChange(target, async () => {})).toBe("nothing changed");
  expect(await lookChange(target, () => paint("white"))).toContain("by up to 21.00:1");
});

it("今の画面の2つの点の色の、コントラスト比を返す", async () => {
  await show(`<div style="display: flex; height: 60px; background: black">
    ${button("", 20, 20)}${button("", 20, 20, "background: white")}</div>`);
  expect(await contrastBetween(tab, [30, 10], [50, 30])).toBeCloseTo(21);
  expect(await contrastBetween(tab, [50, 30], [30, 10])).toBeCloseTo(21);
  expect(await contrastBetween(tab, [25, 5], [35, 15])).toBe(1);
});
