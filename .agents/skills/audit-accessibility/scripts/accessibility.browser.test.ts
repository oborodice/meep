import { afterAll, beforeAll, beforeEach, expect, it, onTestFinished } from "vitest";
import type { Page } from "playwright";
import { openSmallPage } from "../../audit/scripts/test/small-page.ts";
import {
  animations,
  coveredControls,
  focused,
  newWatchedDevice,
  press,
  tree,
  widenSpacing,
} from "./accessibility.ts";

let small: Awaited<ReturnType<typeof openSmallPage>>;
let tab: Page;
beforeAll(async () => {
  small = await openSmallPage(newWatchedDevice);
  tab = small.tab;
});
afterAll(() => small?.close());

const show = (html: string) => small.show(html);
beforeEach(() => show(""));

// main の中の木。段下げは残す
const treeOfMain = async () => (await tree(tab)).split(/\n main ""\n?/)[1];

it("木には、名前・状態・説明を書き、読み上げに渡らないものは書かない", async () => {
  await show(`<input type="checkbox" aria-label="選ぶ" checked aria-describedby="hint">
    <span id="hint" hidden>説明の文</span><button aria-hidden="true">隠した</button>`);
  expect(await treeOfMain()).toBe('  checkbox "選ぶ" checked=true description="説明の文"');
});

it("木には、名前と同じ中の文字・何も伝えない囲み・入力欄の中は書かず、長い値は切る", async () => {
  await show(`<div onclick=""><div><h2>見出し</h2></div><p>段落</p></div>
    <textarea aria-label="メモ">${"あ".repeat(100)}</textarea>`);
  expect(await treeOfMain()).toBe(
    [
      '  heading "見出し" level=2',
      '  paragraph ""',
      '   StaticText "段落"',
      `  textbox "メモ" multiline=true value="${"あ".repeat(60)}"`,
    ].join("\n"),
  );
});

it("木を読んでも、オフラインの再現は解けない", async () => {
  await small.device.setOffline(true);
  onTestFinished(() => small.device.setOffline(false));
  await tree(tab);
  expect(await tab.evaluate(() => navigator.onLine)).toBe(false);
});

it("キーを押すと、選択が移った先と、見えている広さを返す", async () => {
  await show(`<button style="position: absolute; left: 0; top: 100px; width: 90px; height: 90px">前</button>
    <button style="position: absolute; left: 0; top: 300px; width: 90px; height: 90px">次</button>
    <div style="position: absolute; left: 0; top: 300px; width: 90px; height: 60px; background: red"></div>`);
  await tab.getByRole("button", { name: "前" }).focus();
  expect(await focused(tab)).toBe(
    'button "前" focused=true <button> at 0 100 90 90, 9 of 9 points seen',
  );
  expect(await press(tab, "Tab")).toBe(
    'Tab -> button "次" focused=true <button> at 0 300 90 90, 3 of 9 points seen',
  );
});

it("選択のある所が、押しを下へ通すものに隠れていれば、その分を見えている広さから除く", async () => {
  await show(`<button style="position: absolute; left: 0; top: 100px; width: 90px; height: 90px">下</button>
    <div style="position: absolute; left: 0; top: 100px; width: 90px; height: 60px; background: red; pointer-events: none"></div>`);
  await tab.getByRole("button", { name: "下" }).focus();
  expect(await focused(tab)).toContain("3 of 9 points seen");
});

it("選択がページに落ちたら、そうと分かる", async () => {
  await show("<button>消える</button>");
  await tab.getByRole("button", { name: "消える" }).focus();
  await show("");
  expect(await focused(tab)).toContain("<body>");
});

it("選択のある所が読み上げに渡らなければ、そうと分かる", async () => {
  // 別のページを埋め込んだ枠の中は、この木に載らない
  await show('<iframe srcdoc="<button>中</button>"></iframe>');
  await tab.frameLocator("iframe").getByRole("button").focus();
  expect(await focused(tab)).toMatch(/^not in the tree <iframe>/);
});

it("選んでいる間だけ出るもの・大きさのないもの・押せなくしたものは、隠れているとみなさず、選んでいた所も変えない", async () => {
  await show(`<style>a:not(:focus) { position: absolute; clip-path: inset(50%) }</style>
    <button>選んでいる</button><a href="#main">選ぶと出る</a>
    <input type="checkbox" style="appearance: none; position: fixed; width: 0; height: 0; margin: 0">
    <button disabled style="pointer-events: none">押せない</button>`);
  await tab.getByRole("button", { name: "選んでいる" }).focus();
  expect(await coveredControls(tab)).toEqual([]);
  expect(await focused(tab)).toContain('button "選んでいる"');
});

it("送れば全部が見えるものは除いて、切れているものと、隠れているものを返す", async () => {
  await show(`<div style="height: 3000px"></div><button>下のほう</button>
    <div style="overflow: hidden; width: 60px; height: 40px">
      <button style="margin-left: 40px; width: 80px; height: 40px">切れた</button></div>
    <div style="position: relative; width: 90px; height: 90px">
      <button aria-label="隠れた" style="width: 90px; height: 90px"></button>
      <div style="position: absolute; inset: 0 0 30px; background: red"></div></div>
    <div style="position: relative; width: 90px; height: 90px">
      <input placeholder="案内" style="box-sizing: border-box; width: 90px; height: 90px">
      <div style="position: absolute; inset: 0 0 30px; background: red"></div></div>
    <div inert><button style="width: 0">押せない</button></div>
    <button style="visibility: hidden">見えない</button>`);
  expect(await coveredControls(tab)).toEqual([
    "<button> 切れた, 3 of 9 points seen",
    "<button> 隠れた, 3 of 9 points seen",
    '<input placeholder="案内">, 3 of 9 points seen',
  ]);
});

it("1画面に入らないほど離れたものも、それぞれの所まで送って測る", async () => {
  const half = (name: string) => `<div style="position: relative; width: 90px; height: 90px">
    <button aria-label="${name}" style="width: 90px; height: 90px"></button>
    <div style="position: absolute; inset: 0 0 30px; background: red"></div></div>`;
  const space = '<div style="height: 3000px"></div>';
  await show(half("上") + space + half("中") + space + half("下"));
  expect(await coveredControls(tab)).toEqual([
    "<button> 上, 3 of 9 points seen",
    "<button> 中, 3 of 9 points seen",
    "<button> 下, 3 of 9 points seen",
  ]);
});

it("押しを下へ通すものに隠れていれば返し、今は押せなくしたものも、隠れていれば返す", async () => {
  const over = (style: string) =>
    `<div style="position: absolute; inset: 0 0 30px; background: red; ${style}"></div>`;
  const place = (inside: string) =>
    `<div style="position: relative; width: 90px; height: 90px">${inside}</div>`;
  const size = 'style="width: 90px; height: 90px; pointer-events: none"';
  await show(
    place(`<button aria-label="隠れた" ${size}></button>${over("pointer-events: none")}`) +
      place(`<button aria-label="押せない" disabled ${size}></button>${over("")}`),
  );
  expect(await coveredControls(tab)).toEqual([
    "<button> 隠れた, 3 of 9 points seen",
    "<button> 押せない, 3 of 9 points seen",
  ]);
});

it("選ぶと押しを通すようになる透明なものは、隠しているとみなさない", async () => {
  await show(`<style>button:focus + div { pointer-events: none }</style>
    <div style="position: relative; width: 90px; height: 90px">
      <button style="width: 90px; height: 90px">選ぶと押せる</button>
      <div style="position: absolute; inset: 0"></div></div>`);
  expect(await coveredControls(tab)).toEqual([]);
});

it("文字と行の間を、基準の広さにする", async () => {
  await show('<p style="font-size: 100px; line-height: 1">あ</p>');
  onTestFinished(async () => void (await tab.reload()));
  await widenSpacing(tab);
  const spacing = await tab.evaluate(() => {
    const { lineHeight, letterSpacing, wordSpacing, marginBottom } = getComputedStyle(
      document.querySelector("p")!,
    );
    return [lineHeight, letterSpacing, wordSpacing, marginBottom];
  });
  expect(spacing).toEqual(["150px", "12px", "16px", "200px"]);
});

it("動いているものは、動いている項目かアニメーションの名前と、要素の頭で返す", async () => {
  await show(
    `<style>@keyframes blink { to { opacity: 0 } }</style><p style="animation: blink 9s"></p><b style="opacity: 1; transition: opacity 9s"></b>`,
  );
  await tab.evaluate(() => {
    const element = document.querySelector("b")!;
    // 今の値を決めさせてから変えないと、移り変わりにならない
    element.getBoundingClientRect();
    element.style.opacity = "0";
  });
  const found = await animations(tab);
  expect(found.map((line) => line.slice(0, 11)).sort()).toEqual(["blink <p st", "opacity <b "]);
});
