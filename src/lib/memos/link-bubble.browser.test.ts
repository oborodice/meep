import { describe, expect, it, onTestFinished } from "vitest";
import { INSET, measuredTextarea } from "../../test/measured-textarea";
import { LinkBubble } from "./link-bubble.svelte";
import { textPosition } from "./text-position";

// 吹き出しの横の位置を確かめる。縦の位置は、textPosition の上端と高さが行ではなく文字の箱のものになっている件が
// 決まってから確かめる(今の動きを正しいものとして固めないため)。出す・消すの動きは MemoCard のテストで確かめている
// 「見て 」の後ろに置いても1行に収まる、短い URL。
// 本文の終わりを行の右の端近くに置くと、測った位置が1つ下の行になる件があるため、収まる長さにする
const URL = "https://a.jp";

// 言葉の後ろに URL を置いた本文と、その URL の始まり(行の左の端ではない所から始まる)
const AFTER_WORDS = `見て ${URL}`;
const URL_START = AFTER_WORDS.indexOf(URL);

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
    const value = `${"あ".repeat(8)}${URL}/${"a".repeat(40)}`;
    const start = value.indexOf(URL);
    // カーソルは URL の中(本文の終わりは、測った位置が1つ下の行になる件があるため避ける)
    const end = value.length - 1;
    const { input, bubble } = cursorAt(end, value);
    // カーソルは、URL の始まりより下の行にある
    expect(textPosition(input, end).top).toBeGreaterThan(textPosition(input, start).top);
    expect(bubble.current?.left).toBe(FRAME_PADDING);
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
