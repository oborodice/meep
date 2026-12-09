import { describe, expect, it, vi } from "vitest";
import { dataTransfer } from "../../../test/data-transfer";
import { paste } from "../../../test/paste";
import { pastedImages, onImagePaste } from "./paste";

// 貼り付けた中身は、本物のブラウザの DataTransfer で作る

function image(name: string, type = "image/png"): File {
  return new File([""], name, { type });
}

describe("pastedImages", () => {
  it("画像だけなら、貼った順にすべて返す", () => {
    const files = [image("a.png"), image("b.webp", "image/webp")];
    expect(pastedImages(dataTransfer(files)).map((f) => f.name)).toEqual(["a.png", "b.webp"]);
  });

  it("文字も入っていれば、何も返さない(Excel・Word 等からのコピー)", () => {
    expect(pastedImages(dataTransfer([image("a.png")], "セルの文字"))).toEqual([]);
  });

  it("文字がなく、HTML だけなら、画像を返す(ブラウザで「画像をコピー」したとき等)", () => {
    const data = dataTransfer([image("a.png")]);
    data.setData("text/html", '<img src="a.png">');
    expect(pastedImages(data).map((f) => f.name)).toEqual(["a.png"]);
  });

  it("画像でないファイルは拾わない", () => {
    const files = [image("a.pdf", "application/pdf"), image("b.png")];
    expect(pastedImages(dataTransfer(files)).map((f) => f.name)).toEqual(["b.png"]);
  });

  it("中身がなければ、何も返さない", () => {
    expect(pastedImages(null)).toEqual([]);
  });
});

describe("onImagePaste", () => {
  it("画像があれば、いつもの貼り付けを止めて渡す", () => {
    const onpick = vi.fn();
    const textarea = document.createElement("textarea");
    textarea.addEventListener("paste", onImagePaste(onpick));
    expect(paste(textarea, [image("a.png")])).toBe(true);
    expect(onpick.mock.lastCall![0].map((f: File) => f.name)).toEqual(["a.png"]);
  });

  it("画像がなければ、いつもどおり貼り(止めない)、渡さない", () => {
    const onpick = vi.fn();
    const textarea = document.createElement("textarea");
    textarea.addEventListener("paste", onImagePaste(onpick));
    expect(paste(textarea, [], "文字")).toBe(false);
    expect(paste(textarea, [image("a.png")], "文字")).toBe(false);
    expect(onpick).not.toHaveBeenCalled();
  });
});
