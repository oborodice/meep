import { beforeEach, describe, expect, it, vi } from "vitest";
import { LinkBubble } from "./link-bubble.svelte";
import { textPositions } from "./text-position";

// 文字の位置を測る部分は、本物のブラウザでないと測れないため、決まった位置を返すものに置き換える
vi.mock("./text-position", () => ({ textPositions: vi.fn() }));

const LINK = "https://example.com";
const URL_TEXT = `見て ${LINK} です`;
// カーソルを置く、URL の中のどこか
const IN_URL = 10;

type Textarea = Pick<
  HTMLTextAreaElement,
  "value" | "selectionStart" | "selectionEnd" | "offsetTop" | "offsetLeft" | "scrollTop"
> & { getBoundingClientRect: () => Pick<DOMRect, "width"> };

// 入力欄の代わり。カーソルは at に置く(end を渡すと、at から end までを選んだことにする)
function textarea(value: string, at: number, end = at): Textarea {
  return {
    value,
    selectionStart: at,
    selectionEnd: end,
    offsetTop: 8,
    offsetLeft: 4,
    scrollTop: 0,
    getBoundingClientRect: () => ({ width: 200 }),
  };
}

// 入力欄を付けて、選ばれている状態にした LinkBubble
function attached(input: Textarea): LinkBubble {
  const bubble = new LinkBubble("link-hint");
  bubble.attachTextarea(input as HTMLTextAreaElement);
  vi.stubGlobal("document", { activeElement: input });
  return bubble;
}

// 文字の位置は、どれも行の左上にする(位置は link-bubble.browser.test.ts で、本物を測って確かめる)
beforeEach(() => {
  vi.mocked(textPositions).mockImplementation((_, ...indexes) =>
    indexes.map(() => ({ top: 0, left: 0, height: 20 })),
  );
});

describe("入力欄の説明(describe)", () => {
  it("出している間だけ、ほかの説明に続けて案内の ID を足す", () => {
    const bubble = attached(textarea(URL_TEXT, IN_URL));
    expect(bubble.describe({ "aria-describedby": "too-long" })).toEqual({
      "aria-describedby": "too-long",
    });
    bubble.update();
    expect(bubble.describe({ "aria-describedby": "too-long" })).toEqual({
      "aria-describedby": "too-long link-hint",
    });
    expect(bubble.describe({ "aria-describedby": undefined })).toEqual({
      "aria-describedby": "link-hint",
    });
  });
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
    const bubble = new LinkBubble("link-hint");
    const target = element(100, 300);
    bubble.place(target, current(34));
    expect(target.style.left).toBe("34px");
  });

  it("縦は、カーソルの行のすぐ下(行の下端)に置く(上に出して、前の行の文字を隠さないように)", () => {
    const bubble = new LinkBubble("link-hint");
    const target = element(100, 300);
    bubble.place(target, current(34));
    expect(target.style.top).toBe("68px");
  });

  it("最後の行なら、行のすぐ上に置く(下の画像の「×」等に重ならないように)", () => {
    const bubble = new LinkBubble("link-hint");
    const target = element(100, 300);
    bubble.place(target, { ...current(34), lastLine: true });
    // 行の上端(48) - 吹き出しの高さ(30)
    expect(target.style.top).toBe("18px");
  });

  it("右にはみ出すときは、右の端に収まるまで左に寄せる", () => {
    const bubble = new LinkBubble("link-hint");
    const target = element(100, 300);
    bubble.place(target, current(250));
    expect(target.style.left).toBe("200px");
  });

  it("枠より広いときは、左の端にそろえる(左の端より外には出さない)", () => {
    const bubble = new LinkBubble("link-hint");
    const target = element(400, 300);
    bubble.place(target, current(34));
    expect(target.style.left).toBe("0px");
  });
});
