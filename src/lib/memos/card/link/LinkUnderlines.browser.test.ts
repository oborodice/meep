import { createRawSnippet } from "svelte";
import { expect, it, onTestFinished } from "vitest";
import { render } from "vitest-browser-svelte";
import { emulateMedia } from "../../../../test/chromium";
import { measure } from "../../../../test/measured-textarea";
import { quietPeriod } from "../../../../test/wait";
import LinkUnderlines from "./LinkUnderlines.svelte";
import { textPosition } from "./text-position";

// 中に入れる入力欄は、アプリと同じ daisyUI の入力欄にし、測る設定にする。
// はみ出した分は隠す(アプリと同じく、スクロールバーを出さない)。どの URL を見つけるかは link のテストで確かめる
async function shown(body: string, { rows = 10, className = "" } = {}) {
  let textarea!: HTMLTextAreaElement;
  const children = createRawSnippet(() => ({
    render: () => '<textarea class="textarea textarea-ghost"></textarea>',
    setup: (element) => {
      textarea = element as HTMLTextAreaElement;
      measure(textarea, body, { rows, overflowHidden: true });
    },
  }));
  const rendered = await render(LinkUnderlines, { body, class: className, children });
  const layer = rendered.container.querySelector<HTMLElement>("[aria-hidden]")!;
  // 線を引いた所(URL の文字)
  const underlined = () =>
    [...layer.querySelectorAll("span")].filter(
      (span) => getComputedStyle(span).textDecorationLine === "underline",
    );
  return {
    textarea,
    layer,
    underlined,
    changeTo: (next: string) => rendered.rerender({ body: next }),
  };
}

// 線を引いた文字の箱の、入力欄の左上からの位置(1行目と最後の行)
function linePositions(span: HTMLElement, textarea: HTMLTextAreaElement) {
  const origin = textarea.getBoundingClientRect();
  const rects = [...span.getClientRects()];
  const at = (rect: DOMRect) => ({ top: rect.top - origin.top, left: rect.left - origin.left });
  return { first: at(rects[0]), last: at(rects.at(-1)!) };
}

it("URL の所だけに線を引き、写した文字そのものは見せない(入力欄の文字と二重にならないように)", async () => {
  const { layer, underlined } = await shown("見て https://example.com です");
  expect(underlined().map((span) => span.textContent)).toEqual(["https://example.com"]);
  expect(getComputedStyle(layer).color).toBe("rgba(0, 0, 0, 0)");
});

it("線は、入力欄の中の URL の文字と同じ所に引く", async () => {
  const body = "見て https://example.com です";
  const { textarea, underlined } = await shown(body);
  const start = textPosition(textarea, body.indexOf("https"));
  const { first } = linePositions(underlined()[0], textarea);
  expect(first.top).toBeCloseTo(start.top, 0);
  expect(first.left).toBeCloseTo(start.left, 0);
});

it("折り返す長い URL も、入力欄と同じ所で折り返す", async () => {
  const url = `https://example.com/${"a".repeat(60)}`;
  const body = `見て ${url}`;
  const { textarea, underlined } = await shown(body);
  const lastChar = textPosition(textarea, body.length - 1);
  const { first, last } = linePositions(underlined()[0], textarea);
  expect(last.top).toBeGreaterThan(first.top);
  expect(last.top).toBeCloseTo(lastChar.top, 0);
});

// 折り返す長い URL の、1行目の始まりと最後の行が、入力欄の URL の文字と同じ所にあるか
function alignedWithText(span: HTMLElement, textarea: HTMLTextAreaElement, body: string) {
  const start = textPosition(textarea, body.indexOf("https"));
  const lastChar = textPosition(textarea, body.length - 1);
  const { first, last } = linePositions(span, textarea);
  return (
    Math.round(first.top) === Math.round(start.top) &&
    Math.round(first.left) === Math.round(start.left) &&
    Math.round(last.top) === Math.round(lastChar.top)
  );
}

it("入力欄の幅が変わっても(スマホを横にする・サイドバーの開け閉め)、線は URL の文字と同じ所に引き直す", async () => {
  const body = `見て ${`https://example.com/${"a".repeat(60)}`}`;
  const { textarea, underlined } = await shown(body);
  textarea.style.width = "320px";
  await expect.poll(() => alignedWithText(underlined()[0], textarea, body)).toBe(true);
});

it("ブラウザの文字の大きさが変わっても、大きさの変わらない入力欄の線を引き直す", async () => {
  const body = `見て ${`https://example.com/${"a".repeat(60)}`}`;
  const { textarea, underlined } = await shown(body);
  // 字の大きさをページの文字の大きさに合わせ、高さは決めておく(入力欄の大きさが変わらなくても引き直すかを見る)
  textarea.style.fontSize = "1.25rem";
  textarea.style.height = `${textarea.offsetHeight}px`;
  // 大きさの見張りが始めに1度写し直すのを済ませておく(その写し直しで、たまたま合うことがないように)
  await quietPeriod();
  const root = document.documentElement;
  root.style.fontSize = "20px";
  onTestFinished(() => {
    root.style.removeProperty("font-size");
  });
  await expect.poll(() => alignedWithText(underlined()[0], textarea, body)).toBe(true);
});

it("打った文字は、本文が届くのを待たずに写す(長すぎて保存しない本文でも、線がずれないように)", async () => {
  const { textarea, underlined } = await shown("見て");
  textarea.value = "見て https://example.com";
  textarea.dispatchEvent(new Event("input"));
  await expect
    .poll(() => underlined().map((span) => span.textContent))
    .toEqual(["https://example.com"]);
});

it("本文が変われば(ほかの端末やタブの変更)、写し直す", async () => {
  const { underlined, changeTo } = await shown("見て https://a.example");
  await changeTo("見て https://b.example");
  expect(underlined().map((span) => span.textContent)).toEqual(["https://b.example"]);
});

it("入力欄の中を送る(スクロールする)と、線も同じだけ送る", async () => {
  const body = `${"行\n".repeat(5)}https://example.com`;
  const { textarea, layer, underlined } = await shown(body, { rows: 2 });
  textarea.scrollTop = textarea.scrollHeight;
  textarea.dispatchEvent(new Event("scroll"));
  expect(layer.scrollTop).toBe(textarea.scrollTop);
  const start = textPosition(textarea, body.indexOf("https"));
  expect(linePositions(underlined()[0], textarea).first.top).toBeCloseTo(start.top, 0);
});

it("線の色は、入力欄の文字の色(「リンクを開く」と同じく、色は変えず線だけ)", async () => {
  const { textarea, underlined } = await shown("https://example.com");
  expect(getComputedStyle(underlined()[0]).textDecorationColor).toBe(
    getComputedStyle(textarea).color,
  );
});

it("選んでも、入力欄の背景で線を隠さない(選んだ入力欄は、daisyUI の設定で層より上に描かれるため)", async () => {
  const { textarea } = await shown("https://example.com");
  textarea.focus();
  expect(getComputedStyle(textarea).backgroundColor).toBe("rgba(0, 0, 0, 0)");
});

it("渡した class は、入力欄と層を包む囲みに付ける(下の端を薄くする等を、線にも効かせるため)", async () => {
  const { textarea, layer } = await shown("本文", { className: "opacity-35" });
  expect(textarea.parentElement).toBe(layer.parentElement);
  expect(getComputedStyle(layer.parentElement!).opacity).toBe("0.35");
});

it("ハイコントラストの表示でも、写した文字は見せず、線は入力欄の文字と同じ色・同じ所に引く(文字の色を決まった色に替えられ、写した文字が入力欄の文字に重なって見えないように)", async () => {
  await emulateMedia([{ name: "forced-colors", value: "active" }]);
  const body = "見て https://example.com です";
  const { textarea, layer, underlined } = await shown(body);
  expect(getComputedStyle(layer).color).toBe("rgba(0, 0, 0, 0)");
  expect(getComputedStyle(underlined()[0]).textDecorationColor).toBe(
    getComputedStyle(textarea).color,
  );
  const start = textPosition(textarea, body.indexOf("https"));
  const { first } = linePositions(underlined()[0], textarea);
  expect(first.top).toBeCloseTo(start.top, 0);
  expect(first.left).toBeCloseTo(start.left, 0);
});

it("ハイコントラストの表示で選んでも、層を入力欄より手前に描く(選んだ入力欄が層より上に描かれると、ブラウザが文字の裏に敷く背景で線を隠すため)", async () => {
  await emulateMedia([{ name: "forced-colors", value: "active" }]);
  const { textarea, layer, underlined } = await shown("見て https://example.com です");
  textarea.focus();
  // 層は押しても素通りするため、どちらが手前かを測る間だけ、押せるようにする
  layer.style.pointerEvents = "auto";
  const line = underlined()[0].getBoundingClientRect();
  expect(layer.contains(document.elementFromPoint(line.left + 4, line.bottom - 2))).toBe(true);
});
