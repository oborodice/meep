import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthorizedError } from "#shared/api";
import { silenceErrors } from "#shared/test/console";
import { webp } from "../../../test/images";
import { imageFileName, loadImageToSave, saveImage } from "./save-image";
import { hasFinePointer } from "../../focus/pointer";
import { loadImage } from "../load";

// マウスが主の端末(PC)か。共有の画面を開くか、ダウンロードするかが変わる(見分け方は pointer のテストで確かめている)
vi.mock("../../focus/pointer", () => ({ hasFinePointer: vi.fn(() => true) }));
// 画像の読み方は差し替える(端末の保存・サーバからの読み方は、load のテストで確かめている)
vi.mock("../load", () => ({ loadImage: vi.fn() }));

// 共有の画面(Web Share)をまねる。canShare: ファイルを渡せるか。share: 開いたときの動き
function stubShare(canShare: boolean, share: (data: ShareData) => Promise<void> = async () => {}) {
  const spy = vi.fn(share);
  vi.stubGlobal("navigator", { ...navigator, canShare: () => canShare, share: spy });
  return spy;
}

// ダウンロードのリンクを押したか(押した <a> の名前と URL)。本当には落とさない
let downloads: { name: string; href: string }[];

beforeEach(() => {
  vi.mocked(hasFinePointer).mockReturnValue(true);
  downloads = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push({ name: this.download, href: this.href });
  });
});

describe("loadImageToSave", () => {
  beforeEach(() => {
    vi.mocked(loadImage).mockReset();
  });

  it("その画像の大きい画像を読んで返す", async () => {
    const blob = webp();
    vi.mocked(loadImage).mockResolvedValue(blob);
    expect(await loadImageToSave("m", "a")).toBe(blob);
    expect(loadImage).toHaveBeenCalledWith("m", "a", "large");
  });

  it("サーバにもなければ、undefined を返す", async () => {
    vi.mocked(loadImage).mockResolvedValue(undefined);
    expect(await loadImageToSave("m", "a")).toBeUndefined();
  });

  it("読むのに失敗したら(通信の失敗等)、記録して undefined を返す。サインインが要るときは記録しない(同期の処理が画面に出すため)", async () => {
    const logged = silenceErrors();
    vi.mocked(loadImage).mockRejectedValueOnce(new Error("通信の失敗"));
    expect(await loadImageToSave("m", "a")).toBeUndefined();
    expect(logged).toHaveBeenCalledOnce();

    vi.mocked(loadImage).mockRejectedValueOnce(new UnauthorizedError());
    expect(await loadImageToSave("m", "a")).toBeUndefined();
    expect(logged).toHaveBeenCalledOnce();
  });
});

describe("saveImage", () => {
  it("マウスが主の端末(PC)では、共有の画面を出せても、ファイルとしてダウンロードする", async () => {
    const share = stubShare(true);
    await saveImage(webp(), "a.webp");
    expect(share).not.toHaveBeenCalled();
    expect(downloads).toEqual([{ name: "a.webp", href: expect.stringMatching(/^blob:/) }]);
  });

  it("スマホでは、共有の画面を開き、画像を名前を付けたファイルで渡す(ダウンロードはしない)", async () => {
    vi.mocked(hasFinePointer).mockReturnValue(false);
    const share = stubShare(true);
    const blob = webp();
    await saveImage(blob, "a.webp");
    const [file] = share.mock.lastCall![0].files!;
    expect(file.name).toBe("a.webp");
    expect(file.type).toBe(blob.type);
    expect(downloads).toEqual([]);
  });

  it("共有の画面を閉じた(やめた)ときは、何もしない", async () => {
    vi.mocked(hasFinePointer).mockReturnValue(false);
    stubShare(true, async () => {
      throw new DOMException("やめた", "AbortError");
    });
    await saveImage(webp(), "a.webp");
    expect(downloads).toEqual([]);
  });

  it("共有の画面を出せなかったときは、ダウンロードに切り替える", async () => {
    vi.mocked(hasFinePointer).mockReturnValue(false);
    silenceErrors();
    stubShare(true, async () => {
      throw new DOMException("許可されない", "NotAllowedError");
    });
    await saveImage(webp(), "a.webp");
    expect(downloads).toEqual([{ name: "a.webp", href: expect.stringMatching(/^blob:/) }]);
  });

  it("スマホでも、共有の画面でファイルを渡せないブラウザでは、ダウンロードする", async () => {
    vi.mocked(hasFinePointer).mockReturnValue(false);
    const share = stubShare(false);
    await saveImage(webp(), "a.webp");
    expect(share).not.toHaveBeenCalled();
    expect(downloads).toHaveLength(1);
  });
});

describe("imageFileName", () => {
  it("アプリの名前と、保存した日時(端末の時刻)と、画像の形式の拡張子から作る", () => {
    expect(imageFileName("image/webp", new Date(2026, 11, 7, 9, 5, 3))).toBe(
      "Test App-20261207-090503.webp",
    );
  });
});
