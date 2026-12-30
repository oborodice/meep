import { createRawSnippet, tick } from "svelte";
import { describe, expect, it, onTestFinished } from "vitest";
import { render } from "vitest-browser-svelte";
import { emulateMedia } from "../../../../test/chromium";
import { measure, textPosition } from "../../../../test/measured-textarea";
import { quietPeriod } from "../../../../test/wait";
import { fitHeight } from "../../../autosize";
import LinkUnderlines from "./LinkUnderlines.svelte";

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

// 2行分の高さの入力欄の中を少し送っても、続けて終わりまで送っても、頭まで戻しても、線が URL の文字と同じ所にあるか
async function expectScrolledWithText(body: string) {
  const { textarea, underlined } = await shown(body, { rows: 2 });
  const scrollTo = async (top: number) => {
    textarea.scrollTop = top;
    textarea.dispatchEvent(new Event("scroll"));
    await tick();
    const start = textPosition(textarea, body.indexOf("https"));
    expect(linePositions(underlined()[0], textarea).first.top).toBeCloseTo(start.top, 0);
  };
  await scrollTo(10);
  await scrollTo(textarea.scrollHeight);
  expect(textarea.scrollTop).toBeGreaterThan(0);
  await scrollTo(0);
}

it("入力欄の中を送る(スクロールする)と、線も同じだけ送る", async () => {
  const body = `${"行\n".repeat(5)}https://example.com`;
  await expectScrolledWithText(body);
});

it("URL の後に行が続いていても、入力欄の中を送った分だけ、線も送る", async () => {
  await expectScrolledWithText(`https://example.com${"\n行".repeat(8)}`);
});

it("折りたたんだ入力欄の中を送ったまま、高さを測り直しても(ほかの端末からの変更・幅の変更)、線は URL の文字と同じ所にある", async () => {
  const body = `https://example.com${"\n行".repeat(20)}`;
  const { textarea, underlined, changeTo } = await shown(body);
  fitHeight(textarea);
  // 折りたたみと同じく、全文の高さのまま、見える高さだけを抑える
  textarea.style.maxHeight = "80px";
  textarea.scrollTop = 60;
  textarea.dispatchEvent(new Event("scroll"));
  // 送ったときの何倍もの長さになっても合うように、長くしてから、もう一度測る
  const longer = body + "\n行".repeat(100);
  textarea.value = longer;
  await changeTo(longer);
  for (let i = 0; i < 2; i++) {
    fitHeight(textarea);
    expect(textarea.scrollTop).toBe(60);
    const start = textPosition(textarea, 0);
    expect(linePositions(underlined()[0], textarea).first.top).toBeCloseTo(start.top, 0);
  }
});

it("中を送ったまま、カードの並びが変わっても(入力欄の送りは、知らせなしに頭に戻る)、線は URL の文字と同じ所に戻る", async () => {
  const body = `https://example.com${"\n行".repeat(8)}`;
  const { textarea, underlined } = await shown(body, { rows: 2 });
  textarea.scrollTop = textarea.scrollHeight;
  textarea.dispatchEvent(new Event("scroll"));
  const card = textarea.parentElement!;
  card.parentElement!.prepend(card);
  expect(textarea.scrollTop).toBe(0);
  const start = textPosition(textarea, 0);
  expect(linePositions(underlined()[0], textarea).first.top).toBeCloseTo(start.top, 0);
});

it("入力欄からはみ出した行の分は、ページの高さに入れない(折りたたんだ長いメモの下に、空きができないように)", async () => {
  await shown(`${"行\n".repeat(200)}https://example.com`, { rows: 2 });
  const { scrollHeight, clientHeight } = document.documentElement;
  expect(scrollHeight).toBe(clientHeight);
});

it("URL より上に空の行や、空白だけの行、折り返す行があっても、線は URL の文字と同じ所に引く", async () => {
  const body = `\n\n  \n${"あ".repeat(20)}\n\n見て https://example.com です\n次の行`;
  const { textarea, underlined } = await shown(body);
  const start = textPosition(textarea, body.indexOf("https"));
  const { first } = linePositions(underlined()[0], textarea);
  expect(first.top).toBeCloseTo(start.top, 0);
  expect(first.left).toBeCloseTo(start.left, 0);
});

it("長い本文の途中を見ている間に、上の行が長くなっても(ほかの端末やタブの変更)、写した行に合わせてページを動かさない", async () => {
  const body = Array.from({ length: 60 }, (_, i) => `${i} あいうえお https://a.example`).join("\n");
  const { textarea, changeTo } = await shown(body);
  fitHeight(textarea);
  window.scrollTo(0, textarea.offsetHeight / 2);
  await quietPeriod();
  const [before, height] = [window.scrollY, textarea.offsetHeight];
  expect(before).toBeGreaterThan(0);
  const next = "あ".repeat(90) + body;
  textarea.value = next;
  await changeTo(next);
  fitHeight(textarea);
  await quietPeriod();
  expect(textarea.offsetHeight).toBeGreaterThan(height);
  expect(window.scrollY).toBe(before);
});

// 長い本文で打つのが遅くならないように、並べ直す文字を減らす。時間は機械によって変わるため、書き換えた文字で確かめる
describe("打つたびに並べ直す文字", () => {
  // 打って value にした間に、層の中で書き換えた所の文字
  async function rewritten(body: string, value: string): Promise<string[]> {
    const { textarea, layer } = await shown(body);
    const records: MutationRecord[] = [];
    const changes = new MutationObserver((delivered) => void records.push(...delivered));
    onTestFinished(() => changes.disconnect());
    changes.observe(layer, { childList: true, characterData: true, subtree: true });
    textarea.value = value;
    textarea.dispatchEvent(new Event("input"));
    await tick();
    return [...records, ...changes.takeRecords()]
      .flatMap(({ type, target, addedNodes }) =>
        type === "characterData" ? target : [...addedNodes],
      )
      .map((node) => node.textContent ?? "")
      .filter((text) => text !== "");
  }

  it("打った行だけを書き換える(ほかの行は、そのまま残す)", async () => {
    const body = `1行目\n2行目\n3行目\nhttps://example.com`;
    expect(await rewritten(body, body.replace("2行目", "2行目を打つ"))).toEqual(["2行目を打つ"]);
  });

  it("行の途中で改行しても、分けた行だけを書き換える(下の行は、そのまま残す)", async () => {
    const body = `1行目\n2行目\n3行目\nhttps://example.com`;
    const texts = await rewritten(body, body.replace("2行目", "2\n行目"));
    expect(texts.toSorted()).toEqual(["2", "行目"]);
  });

  it("最後の URL のある行より後は、写さない", async () => {
    const body = `https://example.com\n2行目`;
    expect(await rewritten(body, `${body}を打つ`)).toEqual([]);
  });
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
