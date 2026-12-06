import { describe, expect, it, onTestFinished } from "vitest";
import { INSET, LINE, measuredTextarea } from "../../../test/measured-textarea";
import { LinkBubble } from "./link-bubble.svelte";
import { textPosition } from "./text-position";

// 吹き出しの位置を確かめる。出す・消すの動きは MemoCard のテストで確かめている
// 「見て 」の後ろに置いても1行に収まる、短い URL(URL の始まりが、行の左の端にならないように)
const URL = "https://a.jp";

// 言葉の後ろに URL を置いた本文と、その URL の始まり(行の左の端ではない所から始まる)
const AFTER_WORDS = `見て ${URL}`;
const URL_START = AFTER_WORDS.indexOf(URL);

// URL が何行かに折り返す本文と、その URL の始まり
const WRAPPED = `${"あ".repeat(8)}${URL}/${"a".repeat(40)}`;
const WRAPPED_URL_START = WRAPPED.indexOf(URL);

// 入力欄を囲む枠の余白。アプリでは、入力欄はカードの余白の内側にあり、枠の左の端から離れている
const FRAME_PADDING = 30;

// 入力欄を、余白のある枠の中に置いて選び、カーソルを at に置いて、吹き出しを出すかを確かめさせる
function cursorAt(at: number, value: string): { input: HTMLTextAreaElement; bubble: LinkBubble } {
  const frame = document.createElement("div");
  Object.assign(frame.style, { position: "relative", padding: `${FRAME_PADDING}px` });
  document.body.append(frame);
  onTestFinished(() => frame.remove());
  const input = measuredTextarea(value, { rows: 10 });
  frame.append(input);
  const bubble = new LinkBubble();
  bubble.attachTextarea(input);
  input.focus();
  input.setSelectionRange(at, at);
  bubble.update();
  return { input, bubble };
}

describe("吹き出しの左", () => {
  it("URL の始まりがカーソルの行にあれば、URL の始まりにそろえる", () => {
    const { input, bubble } = cursorAt(URL_START + 5, AFTER_WORDS);
    // URL の始まりは、行の左の端ではない(左の端にそろえる場合と区別できるように)
    expect(textPosition(input, URL_START).left).toBeGreaterThan(INSET);
    expect(bubble.current?.left).toBe(FRAME_PADDING + textPosition(input, URL_START).left);
  });

  it("カーソルを URL の中で動かしても、動かない(カーソルに付いて揺れないように)", () => {
    const { input, bubble } = cursorAt(URL_START + 1, AFTER_WORDS);
    const left = bubble.current?.left;
    const end = AFTER_WORDS.length;
    input.setSelectionRange(end, end);
    // URL の終わりも、始まりと同じ行にある
    expect(textPosition(input, end).top).toBe(textPosition(input, URL_START).top);
    bubble.update();
    expect(bubble.current?.left).toBe(left);
  });

  it("URL が前の行から折り返しているときは、入力欄の左の端にそろえる", () => {
    const end = WRAPPED.length;
    const { input, bubble } = cursorAt(end, WRAPPED);
    // カーソルは、URL の始まりより下の行にある
    expect(textPosition(input, end).top).toBeGreaterThan(
      textPosition(input, WRAPPED_URL_START).top,
    );
    expect(bubble.current?.left).toBe(FRAME_PADDING);
  });
});

describe("吹き出しの上", () => {
  // 1行目の上端・下端(入力欄を囲む枠の左上から)
  const LINE_TOP = FRAME_PADDING + INSET;
  const LINE_BOTTOM = LINE_TOP + LINE;

  it("カーソルの行の文字のすぐ下(行の下端か、その少し上)に出す", () => {
    const top = cursorAt(URL_START + 5, AFTER_WORDS).bubble.current?.top ?? 0;
    expect(top).toBeGreaterThan(LINE_TOP + LINE / 2);
    expect(top).toBeLessThanOrEqual(LINE_BOTTOM);
  });

  it("URL が前の行から折り返していても、URL の始まりの行ではなく、カーソルの行の下に出す", () => {
    const firstLine = cursorAt(URL_START + 5, AFTER_WORDS).bubble.current?.top ?? 0;
    const end = WRAPPED.length;
    const { input, bubble } = cursorAt(end, WRAPPED);
    // カーソルは、URL の始まりより下の行にある
    expect(textPosition(input, end).top).toBeGreaterThan(
      textPosition(input, WRAPPED_URL_START).top,
    );
    // カーソルの行は、1行目から何行下か
    const below = (textPosition(input, end).top - textPosition(input, 0).top) / LINE;
    expect(bubble.current?.top).toBe(firstLine + below * LINE);
  });
});

describe("枠に収める(place)", () => {
  // 幅 200px の枠の中に、幅 width の吹き出しを置く
  function placed(left: number, width: number): string {
    const frame = document.createElement("div");
    Object.assign(frame.style, { position: "relative", width: "200px" });
    const element = document.createElement("div");
    Object.assign(element.style, { position: "absolute", width: `${width}px` });
    frame.append(element);
    document.body.append(frame);
    onTestFinished(() => frame.remove());
    new LinkBubble().place(element, { url: URL, top: 0, left });
    return element.style.left;
  }

  it("収まるなら、目安の位置に置く", () => {
    expect(placed(50, 80)).toBe("50px");
  });

  it("右にはみ出すなら、右の端に収まるまで左に寄せる", () => {
    expect(placed(150, 80)).toBe("120px");
  });

  it("枠より広いなら、左の端に置く", () => {
    expect(placed(50, 300)).toBe("0px");
  });
});
