import { beforeEach, describe, expect, it, vi } from "vitest";
import { LinkBubble } from "./link-bubble.svelte";
import { textPosition, type TextPosition } from "./text-position";

// 文字の位置を測る部分は、本物のブラウザでないと測れないため、決まった位置を返すものに置き換える
vi.mock("./text-position", () => ({ textPosition: vi.fn() }));

const LINK = "https://example.com";
const URL_TEXT = `見て ${LINK} です`;
// URL は 3 文字目から始まる
const URL_START = 3;
// カーソルを置く、URL の中のどこか
const IN_URL = 10;

type Textarea = Pick<
  HTMLTextAreaElement,
  "value" | "selectionStart" | "selectionEnd" | "offsetTop" | "offsetLeft"
>;

// 入力欄の代わり。カーソルは at に置く(end を渡すと、at から end までを選んだことにする)
function textarea(value: string, at: number, end = at): Textarea {
  return { value, selectionStart: at, selectionEnd: end, offsetTop: 8, offsetLeft: 4 };
}

// 入力欄を付けて、選ばれている状態にした LinkBubble
function attached(input: Textarea): LinkBubble {
  const bubble = new LinkBubble();
  bubble.attachTextarea(input as HTMLTextAreaElement);
  vi.stubGlobal("document", { activeElement: input });
  return bubble;
}

// 文字の位置。index ごとに返す位置を決め、決めていない位置は行の左上にする
function positions(byIndex: Record<number, Partial<TextPosition>>) {
  vi.mocked(textPosition).mockImplementation((_, index) => ({
    top: 0,
    left: 0,
    height: 20,
    ...byIndex[index],
  }));
}

beforeEach(() => {
  positions({});
});

describe("出すかどうか(update)", () => {
  it("カーソルが URL の上にあれば、その URL で出す", () => {
    const bubble = attached(textarea(URL_TEXT, IN_URL));
    bubble.update();
    expect(bubble.current?.url).toBe(LINK);
  });

  it("範囲を選んでいるときは出さない(コピー等の邪魔をしないように)", () => {
    const bubble = attached(textarea(URL_TEXT, IN_URL, IN_URL + 2));
    bubble.update();
    expect(bubble.current).toBeNull();
  });

  it("URL の上から外れたら消す", () => {
    const input = textarea(URL_TEXT, IN_URL);
    const bubble = attached(input);
    bubble.update();
    input.selectionStart = input.selectionEnd = 0;
    bubble.update();
    expect(bubble.current).toBeNull();
  });

  it("入力欄が選ばれていないときは、何もしない", () => {
    const bubble = attached(textarea(URL_TEXT, IN_URL));
    vi.stubGlobal("document", { activeElement: null });
    bubble.update();
    expect(bubble.current).toBeNull();
  });
});

describe("吹き出しを置く目安の位置", () => {
  it("上端・下端はカーソルの行、左は URL の始まり(入力欄の位置から足す)", () => {
    positions({ [IN_URL]: { top: 40, left: 90 }, [URL_START]: { top: 40, left: 30 } });
    const bubble = attached(textarea(URL_TEXT, IN_URL));
    bubble.update();
    // 上端: 入力欄の上(8) + 行の上端(40)。下端: さらに行の高さ(20)。左: 入力欄の左(4) + URL の始まり(30)
    expect(bubble.current).toMatchObject({ lineTop: 48, lineBottom: 68, left: 34 });
  });

  it("URL が前の行から続いているときは、左を行の左端にそろえる", () => {
    positions({ [IN_URL]: { top: 40, left: 90 }, [URL_START]: { top: 20, left: 30 } });
    const bubble = attached(textarea(URL_TEXT, IN_URL));
    bubble.update();
    expect(bubble.current).toMatchObject({ lineTop: 48, lineBottom: 68, left: 4 });
  });

  it("本文の終わりがカーソルと同じ行にあれば、最後の行", () => {
    positions({ [IN_URL]: { top: 40 }, [URL_TEXT.length]: { top: 40 } });
    const bubble = attached(textarea(URL_TEXT, IN_URL));
    bubble.update();
    expect(bubble.current?.lastLine).toBe(true);
  });

  it("本文の終わりがカーソルより下の行にあれば、最後の行ではない", () => {
    positions({ [IN_URL]: { top: 40 }, [URL_TEXT.length]: { top: 60 } });
    const bubble = attached(textarea(URL_TEXT, IN_URL));
    bubble.update();
    expect(bubble.current?.lastLine).toBe(false);
  });
});

describe("離れたとき(hideUnlessTo)", () => {
  function shown() {
    const input = textarea(URL_TEXT, IN_URL);
    const bubble = attached(input);
    const element = {} as HTMLElement;
    const forget = bubble.attachBubble(element);
    bubble.update();
    return { bubble, input, element, forget };
  }

  it("吹き出しへ移るときは、消さない(Tab で入力欄から吹き出しへ)", () => {
    const { bubble, element } = shown();
    bubble.hideUnlessTo(element);
    expect(bubble.current).not.toBeNull();
  });

  it("入力欄へ移るときは、消さない(吹き出しから入力欄へ戻る)", () => {
    const { bubble, input } = shown();
    bubble.hideUnlessTo(input as HTMLTextAreaElement);
    expect(bubble.current).not.toBeNull();
  });

  it.each([
    ["ほかの要素", {} as EventTarget],
    ["どこでもない(画面の外等)", null],
  ])("%s へ移るときは、消す", (_, next) => {
    const { bubble } = shown();
    bubble.hideUnlessTo(next);
    expect(bubble.current).toBeNull();
  });

  it("吹き出しが消えた後は、その吹き出しへの移動でも消す(残った吹き出しを覚えていない)", () => {
    const { bubble, element, forget } = shown();
    forget();
    bubble.hideUnlessTo(element);
    expect(bubble.current).toBeNull();
  });
});

describe("吹き出しを置く(place)", () => {
  // 吹き出しの代わり。frame は、位置の基準にする枠(入力欄を囲む枠)の幅。高さは 30
  function element(width: number, frame: number) {
    return {
      style: {} as CSSStyleDeclaration,
      offsetWidth: width,
      offsetHeight: 30,
      offsetParent: { clientWidth: frame },
    } as unknown as HTMLElement;
  }

  // 吹き出しを置く目安の位置。違いは左だけにする(最後の行ではない)
  function current(left: number) {
    return { url: LINK, lineTop: 48, lineBottom: 68, left, lastLine: false };
  }

  it("収まるときは、目安の位置にそのまま置く", () => {
    const bubble = new LinkBubble();
    const target = element(100, 300);
    bubble.place(target, current(34));
    expect(target.style.left).toBe("34px");
  });

  it("縦は、カーソルの行のすぐ下(行の下端)に置く(上に出して、前の行の文字を隠さないように)", () => {
    const bubble = new LinkBubble();
    const target = element(100, 300);
    bubble.place(target, current(34));
    expect(target.style.top).toBe("68px");
  });

  it("最後の行なら、行のすぐ上に置く(下の画像の「×」等に重ならないように)", () => {
    const bubble = new LinkBubble();
    const target = element(100, 300);
    bubble.place(target, { ...current(34), lastLine: true });
    // 行の上端(48) - 吹き出しの高さ(30)
    expect(target.style.top).toBe("18px");
  });

  it("右にはみ出すときは、右の端に収まるまで左に寄せる", () => {
    const bubble = new LinkBubble();
    const target = element(100, 300);
    bubble.place(target, current(250));
    expect(target.style.left).toBe("200px");
  });

  it("枠より広いときは、左の端にそろえる(左の端より外には出さない)", () => {
    const bubble = new LinkBubble();
    const target = element(400, 300);
    bubble.place(target, current(34));
    expect(target.style.left).toBe("0px");
  });
});
