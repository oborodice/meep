import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drag } from "../../../test/drop";
import { imageFile } from "../../../test/images";
import { DropZone, preventFileDrop } from "./drop.svelte";

// ドラッグの知らせは、本物のブラウザの DragEvent と DataTransfer で作る

let zone: HTMLDivElement;
let child: HTMLSpanElement;
let ondrop: ReturnType<typeof vi.fn<(files: File[]) => void>>;
let dropZone: DropZone;
let detach: () => void;

beforeEach(() => {
  zone = document.createElement("div");
  child = document.createElement("span");
  zone.append(child);
  document.body.append(zone);
  ondrop = vi.fn();
  dropZone = new DropZone(ondrop);
  detach = dropZone.attach(zone);
});

afterEach(() => {
  detach();
  zone.remove();
});

describe("上に来ている間", () => {
  it("ファイルを持って入ったら over になり、出たら戻る", () => {
    expect(dropZone.over).toBe(false);
    expect(drag(zone, "dragenter", [imageFile("a.png")])).toBe(true);
    expect(dropZone.over).toBe(true);
    drag(zone, "dragleave", [imageFile("a.png")]);
    expect(dropZone.over).toBe(false);
  });

  it("中の要素に出入りしても over のまま。全部出たら戻る", () => {
    const files = [imageFile("a.png")];
    drag(zone, "dragenter", files);
    // 中の要素に入ると、中の要素に入った知らせの後で、外の要素から出た知らせが届く
    drag(child, "dragenter", files);
    drag(zone, "dragleave", files);
    expect(dropZone.over).toBe(true);
    drag(child, "dragleave", files);
    expect(dropZone.over).toBe(false);
  });

  it("入らずに出た知らせが先に来ても、その後に入って出たら戻る(数は 0 より下にならない)", () => {
    const files = [imageFile("a.png")];
    drag(zone, "dragleave", files);
    drag(zone, "dragenter", files);
    expect(dropZone.over).toBe(true);
    drag(zone, "dragleave", files);
    expect(dropZone.over).toBe(false);
  });

  it("上で動かす間は、既定の動きを止めて、落とせるとブラウザに伝える", () => {
    expect(drag(zone, "dragover", [imageFile("a.png")])).toBe(true);
  });
});

describe("落とす", () => {
  it("落としたファイルを全部(画像でないものも)渡し、既定の動きを止め、over を戻す", () => {
    const files = [imageFile("a.png"), imageFile("b.pdf", "application/pdf")];
    drag(zone, "dragenter", files);
    expect(drag(child, "drop", files)).toBe(true);
    expect(ondrop.mock.lastCall![0].map((f: File) => f.name)).toEqual(["a.png", "b.pdf"]);
    expect(dropZone.over).toBe(false);
  });

  it("落とした後に、また持って来たら over になり、1回出たら戻る(数え直す)", () => {
    const files = [imageFile("a.png")];
    drag(zone, "dragenter", files);
    drag(child, "dragenter", files);
    drag(child, "drop", files);
    drag(zone, "dragenter", files);
    expect(dropZone.over).toBe(true);
    drag(zone, "dragleave", files);
    expect(dropZone.over).toBe(false);
  });
});

describe("ファイルでないもの", () => {
  it("文字やリンクを持って来て落としても、何もしない(ブラウザに任せる)", () => {
    expect(drag(zone, "dragenter", [], "文字")).toBe(false);
    expect(dropZone.over).toBe(false);
    expect(drag(zone, "dragover", [], "文字")).toBe(false);
    expect(drag(zone, "drop", [], "文字")).toBe(false);
    expect(ondrop).not.toHaveBeenCalled();
  });
});

describe("見張りをやめる", () => {
  it("over を戻し、その後は落としても何もしない", () => {
    drag(zone, "dragenter", [imageFile("a.png")]);
    detach();
    expect(dropZone.over).toBe(false);
    expect(drag(zone, "drop", [imageFile("a.png")])).toBe(false);
    expect(ondrop).not.toHaveBeenCalled();
  });
});

describe("preventFileDrop", () => {
  it("ファイルなら既定の動き(ブラウザで開く)を止め、文字なら止めない", () => {
    const target = document.createElement("div");
    target.addEventListener("drop", preventFileDrop);
    expect(drag(target, "drop", [imageFile("a.png")])).toBe(true);
    expect(drag(target, "drop", [], "文字")).toBe(false);
  });
});
