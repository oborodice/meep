import { afterAll, beforeAll, beforeEach, expect, it, onTestFinished } from "vitest";
import type { Page } from "playwright";
import { openSmallPage } from "../../audit/scripts/test/small-page.ts";
import {
  animations,
  announced,
  contrast,
  contrastOnPicture,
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
beforeEach(async () => {
  await show("");
  await announced(tab);
});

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

it("読み上げの囲みに入った文を、読まれない所を除いて、1度だけ返す", async () => {
  await show('<p role="status"></p><p id="other"></p>');
  await tab.evaluate(() => {
    document.querySelector("[role=status]")!.innerHTML = '<i aria-hidden="true">1/2</i>1枚目';
    document.querySelector("#other")!.textContent = "囲みの外";
  });
  expect(await announced(tab)).toEqual(["status: 1枚目"]);
  expect(await announced(tab)).toEqual([]);
});

it("囲みから文が消えただけのときは、何も返さない", async () => {
  await show('<p role="status"><b>残る</b><i>消える</i></p>');
  await announced(tab);
  await tab.evaluate(() => document.querySelector("i")!.remove());
  expect(await announced(tab)).toEqual([]);
});

it("読み上げに渡らないものが増えた・変わっただけのときは、何も返さない", async () => {
  await show('<p role="status">残る<i aria-hidden="true">1</i></p>');
  await announced(tab);
  await tab.evaluate(() => {
    document.querySelector("i")!.firstChild!.nodeValue = "2";
    document.querySelector("i")!.append("3");
    document
      .querySelector("p")!
      .insertAdjacentHTML("beforeend", '<b aria-hidden="true"><u role="alert">印</u></b>');
  });
  expect(await announced(tab)).toEqual([]);
});

it("role のない aria-live の囲みも、囲みとして扱う", async () => {
  await show('<p aria-live="polite"></p>');
  await tab.evaluate(() => (document.querySelector("[aria-live]")!.textContent = "保存した"));
  expect(await announced(tab)).toEqual(["polite: 保存した"]);
});

it("今ある文を書き換えたときも、囲みの文を返す", async () => {
  await show('<p role="status">1件</p>');
  await announced(tab);
  await tab.evaluate(
    () => (document.querySelector("[role=status]")!.firstChild!.nodeValue = "2件"),
  );
  expect(await announced(tab)).toEqual(["status: 2件"]);
});

it("文と一緒に現れた囲みは、読まれないことがあると分かるように書く", async () => {
  await show('<p role="alert">失敗</p>');
  expect(await announced(tab)).toEqual(["arrived with its text, may not be read: alert: 失敗"]);
});

it("操作できない所の囲みに入った文は、読まれないと分かるように書く", async () => {
  await show(`<p role="alert"></p>
    <dialog><p role="log"></p><div inert><p role="status"></p></div></dialog>`);
  await tab.evaluate(() => {
    document.querySelector("dialog")!.showModal();
    for (const region of document.querySelectorAll("[role]")) region.textContent = "失敗";
  });
  expect(await announced(tab)).toEqual([
    "inert, not read: alert: 失敗",
    "log: 失敗",
    "inert, not read: status: 失敗",
  ]);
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
    <div inert><button style="width: 0">押せない</button></div>
    <button style="visibility: hidden">見えない</button>`);
  expect(await coveredControls(tab)).toEqual([
    "<button> 切れた, 3 of 9 points seen",
    "<button> 隠れた, 3 of 9 points seen",
  ]);
});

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

it("文字の色は、自分の文字を持つ要素とアイコンだけを測る", async () => {
  await show(`<section style="color: red"><p style="color: black">中の文字</p></section>
    <button aria-label="閉じる" style="background: white; color: black"><svg></svg></button>
    <input value=""><input value="打った文字" style="background: white; color: black">`);
  expect(await contrast(tab, "main *")).toEqual([
    "21.00 <p> 中の文字",
    "21.00 <svg> 閉じる",
    "21.00 <input> ",
  ]);
});

it("案内の文字は、出ているものだけを、その色で測る", async () => {
  await show(`<style>input::placeholder { color: rgb(0 0 0 / 0.5) }</style>
    <input placeholder="案内" style="background: white">
    <input placeholder="隠れた案内" value="打った文字">`);
  expect(await contrast(tab, "main input", "placeholder")).toEqual(["4.00 <input> 案内"]);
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
