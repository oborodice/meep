import { describe, expect, it, vi } from "vitest";
import { autosize } from "./autosize";
import { onTextStyleChange } from "./text-style";

// 見本をページに置いて見張るため、置き換える(見張り方は text-style.browser.test.ts)
const stopWatching = vi.hoisted(() => vi.fn());
vi.mock("./text-style", () => ({ onTextStyleChange: vi.fn(() => stopWatching) }));

// 入力欄の代わり。content は中身の高さ、border は上下の枠の太さの合計。
// 本物と同じく、scrollHeight は、高さが決まっていれば中身より低くならない(縮めるには、先に高さを外す(auto)必要がある)
class FakeTextarea extends EventTarget {
  style = {} as CSSStyleDeclaration;
  content: number;
  border: number;
  constructor(content: number, border = 0) {
    super();
    this.content = content;
    this.border = border;
  }
  // 枠の内側と外側の高さ(差が枠の太さになる)
  get clientHeight(): number {
    return this.scrollHeight;
  }
  get offsetHeight(): number {
    return this.scrollHeight + this.border;
  }
  get scrollHeight(): number {
    const height = this.style.height;
    return height && height !== "auto" ? Math.max(this.content, parseInt(height)) : this.content;
  }
}

// 中身の高さが content の入力欄に、高さ合わせを付けた後
function attached(content: number, border = 0) {
  const input = new FakeTextarea(content, border);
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

  it("上下の枠の分を足す(高さに枠も含まれるため)", () => {
    const { input } = attached(120, 2);
    expect(input.style.height).toBe("122px");
  });

  it("外したら、入力しても合わせない", () => {
    const { input, detach } = attached(120);
    detach();
    typeTo(input, 200);
    expect(input.style.height).toBe("120px");
  });

  it("文字の間・行の高さが変わったら、入力しなくても合わせ直し、外したら見るのをやめる", () => {
    const { input, detach } = attached(120);
    const [[changed]] = vi.mocked(onTextStyleChange).mock.calls;
    input.content = 200;
    changed();
    expect(input.style.height).toBe("200px");
    detach();
    expect(stopWatching).toHaveBeenCalledOnce();
  });
});
