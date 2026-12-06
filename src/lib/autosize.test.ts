import { describe, expect, it } from "vitest";
import { autosize } from "./autosize";

// 入力欄の代わり。content は中身の高さ。
// 本物と同じく、scrollHeight は、高さが決まっていれば中身より低くならない(縮めるには、先に高さを外す(auto)必要がある)
class FakeTextarea extends EventTarget {
  style = {} as CSSStyleDeclaration;
  content: number;
  constructor(content: number) {
    super();
    this.content = content;
  }
  get scrollHeight(): number {
    const height = this.style.height;
    return height && height !== "auto" ? Math.max(this.content, parseInt(height)) : this.content;
  }
}

// 中身の高さが content の入力欄に、高さ合わせを付けた後
function attached(content: number) {
  const input = new FakeTextarea(content);
  const detach = autosize(input as unknown as HTMLTextAreaElement);
  return { input, detach };
}

// 中身の高さを変えて、入力したことにする
function typeTo(input: FakeTextarea, content: number) {
  input.content = content;
  input.dispatchEvent(new Event("input"));
}

describe("入力欄に付ける(autosize)", () => {
  it("付けた時点で、つまみとスクロールバーを消し、中身の高さに合わせる", () => {
    const { input } = attached(120);
    expect(input.style).toMatchObject({ resize: "none", overflow: "hidden", height: "120px" });
  });

  it("入力のたびに、中身の高さに合わせる(伸ばす・縮める)", () => {
    const { input } = attached(120);
    typeTo(input, 200);
    expect(input.style.height).toBe("200px");
    typeTo(input, 80);
    expect(input.style.height).toBe("80px");
  });

  it("外したら、入力しても合わせない", () => {
    const { input, detach } = attached(120);
    detach();
    typeTo(input, 200);
    expect(input.style.height).toBe("120px");
  });
});
