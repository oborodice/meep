import { describe, expect, it, onTestFinished } from "vitest";
import {
  INSET,
  laidOutCopies,
  LINE,
  measuredTextarea,
  textPosition,
} from "../../../../test/measured-textarea";
import { quietPeriod } from "../../../../test/wait";
import { LinkBubble } from "./link-bubble.svelte";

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
  const bubble = new LinkBubble("link-hint");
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

describe("カーソルの行", () => {
  // 1行目の上端・下端(入力欄を囲む枠の左上から)
  const LINE_TOP = FRAME_PADDING + INSET;
  const LINE_BOTTOM = LINE_TOP + LINE;

  it("上端・下端は、カーソルの行の文字の上端・下端(行の端か、その少し内側)", () => {
    const current = cursorAt(URL_START + 5, AFTER_WORDS).bubble.current;
    expect(current?.lineTop).toBeGreaterThanOrEqual(LINE_TOP);
    expect(current?.lineTop).toBeLessThan(LINE_TOP + LINE / 2);
    expect(current?.lineBottom).toBeGreaterThan(LINE_TOP + LINE / 2);
    expect(current?.lineBottom).toBeLessThanOrEqual(LINE_BOTTOM);
  });

  it("URL が前の行から折り返していても、URL の始まりの行ではなく、カーソルの行を使う", () => {
    const firstLine = cursorAt(URL_START + 5, AFTER_WORDS).bubble.current;
    const end = WRAPPED.length;
    const { input, bubble } = cursorAt(end, WRAPPED);
    // カーソルは、URL の始まりより下の行にある
    expect(textPosition(input, end).top).toBeGreaterThan(
      textPosition(input, WRAPPED_URL_START).top,
    );
    // カーソルの行は、1行目から何行下か
    const below = (textPosition(input, end).top - textPosition(input, 0).top) / LINE;
    expect(bubble.current?.lineTop).toBe((firstLine?.lineTop ?? 0) + below * LINE);
    expect(bubble.current?.lineBottom).toBe((firstLine?.lineBottom ?? 0) + below * LINE);
  });

  it("本文の最後の行なら、最後の行と分かる", () => {
    expect(cursorAt(URL_START + 5, AFTER_WORDS).bubble.current?.lastLine).toBe(true);
  });

  it("前に行があっても、本文の最後の行なら、最後の行と分かる", () => {
    const value = `前の行\n${AFTER_WORDS}`;
    expect(cursorAt(value.length, value).bubble.current?.lastLine).toBe(true);
  });

  it("後ろに行が続くなら、最後の行ではない", () => {
    expect(cursorAt(URL_START + 5, `${AFTER_WORDS}\n次の行`).bubble.current?.lastLine).toBe(false);
  });

  it("カーソルの行より後は、測るために並べない(長い本文で打つのが遅くならないように)", async () => {
    const { bubble } = cursorAt(URL_START + 5, `${AFTER_WORDS}\n次の行\n終わり`);
    expect(await laidOutCopies(() => bubble.update())).toEqual([`${AFTER_WORDS}\n`]);
  });

  it("後ろの文字が折り返して次の行に続くなら、最後の行ではない", () => {
    const value = `${AFTER_WORDS} ${"あ".repeat(20)}`;
    const { input, bubble } = cursorAt(URL_START + 5, value);
    // 後ろの文字は、URL より下の行まで続いている
    expect(textPosition(input, value.length).top).toBeGreaterThan(
      textPosition(input, URL_START).top,
    );
    expect(bubble.current?.lastLine).toBe(false);
  });
});

// 出している間に付いていくことは、OpenLinkBubble のテストで確かめている
describe("付いていくとき(followTextarea)", () => {
  // 付いていき始めた後に(stop なら、やめた後に)、css を当てる。当てる前と後の、吹き出しを置く目安を返す
  async function change(css: string, { stop }: { stop: boolean }) {
    const { bubble } = cursorAt(URL_START + 5, AFTER_WORDS);
    const unfollow = bubble.followTextarea();
    if (stop) unfollow();
    else onTestFinished(unfollow);
    const before = bubble.current;
    const style = document.head.appendChild(document.createElement("style"));
    // 戻した知らせも済ませておく(次のテストで、文字の設定が変わったことにならないように)
    onTestFinished(async () => {
      style.remove();
      await quietPeriod();
    });
    style.textContent = css;
    await quietPeriod();
    return { before, after: bubble.current };
  }

  it.each([
    ["入力欄の幅", "textarea { width: 150px !important; }"],
    ["文字の間", "* { letter-spacing: 1px !important; }"],
  ])("やめたら、%s が変わっても、置き直さない", async (_, css) => {
    const { before, after } = await change(css, { stop: true });
    expect(after).toBe(before);
  });

  it("高さだけが変わっても、置き直さない(長い本文では、測るのに時間がかかるため)", async () => {
    const { before, after } = await change("textarea { height: 400px !important; }", {
      stop: false,
    });
    expect(after).toBe(before);
  });

  it("高さが変わって、中の送りが戻ったら、置き直す(折りたたんだ欄を選び直して、全文が出たとき等)", async () => {
    const { input, bubble } = cursorAt(URL_START + 5, `${AFTER_WORDS}${"\n行".repeat(8)}`);
    input.style.height = `${LINE * 3}px`;
    input.scrollTop = LINE;
    expect(input.scrollTop).toBe(LINE);
    bubble.update();
    onTestFinished(bubble.followTextarea());
    const before = bubble.current!.lineTop;
    input.style.height = "400px";
    await expect.poll(() => bubble.current!.lineTop).toBe(before + LINE);
  });

  it("URL で終わる本文が、同じ URL で終わる本文に替わって高さが変わったら、幅と中の送りが同じでも、置き直す(吹き出しを選んでいる間に、ほかの端末で上に行が足されたとき等)", async () => {
    const { input, bubble } = cursorAt(URL_START + 5, AFTER_WORDS);
    input.style.height = "200px";
    onTestFinished(bubble.followTextarea());
    await quietPeriod();
    const before = bubble.current!.lineTop;
    input.value = `足された行\n${input.value}`;
    input.style.height = "400px";
    await expect.poll(() => bubble.current!.lineTop).toBe(before + LINE);
  });

  it("幅の変化が1pxに満たなくても、折り返しが変わったら置き直す", async () => {
    const { input, bubble } = cursorAt(URL_START + 5, AFTER_WORDS);
    // 1行にちょうど収まる幅を、0.05px 刻みで探す(収まらなくなる、すぐ手前)。初めは、早く済むよう 1px 刻みで近づく
    const wrapped = () => textPosition(input, URL_START).top > textPosition(input, 0).top;
    let width = 200;
    while (!wrapped()) input.style.width = `${(width -= 1)}px`;
    input.style.width = `${(width += 1)}px`;
    while (!wrapped()) input.style.width = `${(width -= 0.05)}px`;
    input.style.width = `${width + 0.05}px`;
    expect(wrapped()).toBe(false);
    bubble.update();
    onTestFinished(bubble.followTextarea());
    const before = bubble.current!.lineTop;
    input.style.width = `${width}px`;
    await expect.poll(() => bubble.current!.lineTop).toBe(before + LINE);
  });
});
