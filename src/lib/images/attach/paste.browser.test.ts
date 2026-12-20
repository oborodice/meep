import { describe, expect, it, vi } from "vitest";
import { imageFile } from "../../../test/images";
import { paste } from "../../../test/paste";
import { onImagePaste } from "./paste";

// 貼り付けた中身は、本物のブラウザの DataTransfer で作る

function pasteTarget() {
  const onpick = vi.fn();
  const textarea = document.createElement("textarea");
  textarea.addEventListener("paste", onImagePaste(onpick));
  const picked = (): string[] => onpick.mock.lastCall![0].map((f: File) => f.name);
  return { onpick, textarea, picked };
}

describe("onImagePaste", () => {
  it("画像があれば、いつもの貼り付けを止めて、貼った順にすべて渡す", () => {
    const { textarea, picked } = pasteTarget();
    const files = [imageFile("a.png"), imageFile("b.webp", "image/webp")];
    expect(paste(textarea, files)).toBe(true);
    expect(picked()).toEqual(["a.png", "b.webp"]);
  });

  it("画像がなければ、いつもどおり貼り(止めない)、渡さない", () => {
    const { onpick, textarea } = pasteTarget();
    expect(paste(textarea, [], "文字")).toBe(false);
    expect(onpick).not.toHaveBeenCalled();
  });

  it("文字も入っていれば、画像があっても、いつもどおり貼り、渡さない(Excel・Word 等からのコピー)", () => {
    const { onpick, textarea } = pasteTarget();
    expect(paste(textarea, [imageFile("a.png")], "セルの文字")).toBe(false);
    expect(onpick).not.toHaveBeenCalled();
  });

  it("文字がなく、HTML だけなら、画像を渡す(ブラウザで「画像をコピー」したとき等)", () => {
    const { textarea, picked } = pasteTarget();
    expect(paste(textarea, [imageFile("a.png")], undefined, '<img src="a.png">')).toBe(true);
    expect(picked()).toEqual(["a.png"]);
  });

  it("画像でないファイルは拾わない", () => {
    const { textarea, picked } = pasteTarget();
    expect(paste(textarea, [imageFile("a.pdf", "application/pdf"), imageFile("b.png")])).toBe(true);
    expect(picked()).toEqual(["b.png"]);
  });

  it("中身がなければ、いつもどおりにし、渡さない", () => {
    const { onpick, textarea } = pasteTarget();
    const event = new ClipboardEvent("paste", { cancelable: true });
    textarea.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(onpick).not.toHaveBeenCalled();
  });
});
