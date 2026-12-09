import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthorizedError } from "#shared/api";
import { loadImage } from "./load";
import { Thumbnail } from "./thumbnail.svelte";

// 画像の読み方は差し替える(端末の保存・サーバーから読むことは、load の結合テストで確かめている)
vi.mock("./load", () => ({ loadImage: vi.fn() }));

function image(text = "thumb"): Blob {
  return new Blob([text], { type: "image/webp" });
}

// 読み終わるのを、テストから進める形にする
function loadOnDemand() {
  let finish!: (blob: Blob | undefined) => void;
  vi.mocked(loadImage).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  return (blob: Blob | undefined) => finish(blob);
}

beforeEach(() => {
  vi.mocked(loadImage).mockReset();
});

describe("読む", () => {
  it("サムネイルを読み、その URL を作る", async () => {
    const blob = image();
    vi.mocked(loadImage).mockResolvedValue(blob);
    const createObjectURL = vi.spyOn(URL, "createObjectURL");
    const thumbnail = new Thumbnail("i");
    expect(thumbnail.url).toBeNull();

    await thumbnail.load();
    expect(loadImage).toHaveBeenCalledExactlyOnceWith("i", "thumb");
    expect(createObjectURL).toHaveBeenCalledExactlyOnceWith(blob);
    expect(thumbnail.url).toBe(createObjectURL.mock.results[0].value);
  });

  it("もう出していれば、読み直さない", async () => {
    vi.mocked(loadImage).mockResolvedValue(image());
    const thumbnail = new Thumbnail("i");
    await thumbnail.load();
    await thumbnail.load();
    expect(loadImage).toHaveBeenCalledOnce();
  });

  it("読んでいる途中にまた呼ばれても、重ねて読まない", async () => {
    const finish = loadOnDemand();
    const thumbnail = new Thumbnail("i");
    const first = thumbnail.load();
    await thumbnail.load();
    expect(loadImage).toHaveBeenCalledOnce();
    finish(image());
    await first;
    expect(thumbnail.url).not.toBeNull();
  });
});

describe("出せないとき", () => {
  it("まだサーバーにない(undefined)なら出さず、次に呼ばれたら読み直す", async () => {
    vi.mocked(loadImage).mockResolvedValueOnce(undefined).mockResolvedValueOnce(image());
    const thumbnail = new Thumbnail("i");
    await thumbnail.load();
    expect(thumbnail.url).toBeNull();
    await thumbnail.load();
    expect(thumbnail.url).not.toBeNull();
  });

  it("読めなかったら(500・通信の失敗等)出さずに記録し、次に呼ばれたら読み直す", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = new Error("Failed to fetch image i/thumb (500)");
    vi.mocked(loadImage).mockRejectedValueOnce(failure).mockResolvedValueOnce(image());
    const thumbnail = new Thumbnail("i");
    await thumbnail.load();
    expect(thumbnail.url).toBeNull();
    expect(error).toHaveBeenCalledExactlyOnceWith(failure);
    await thumbnail.load();
    expect(thumbnail.url).not.toBeNull();
  });

  it("ログインが要る(401)なら、出さず、記録もしない(同期の処理がログイン画面にするため)", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(loadImage).mockRejectedValue(new UnauthorizedError());
    const thumbnail = new Thumbnail("i");
    await thumbnail.load();
    expect(thumbnail.url).toBeNull();
    expect(error).not.toHaveBeenCalled();
  });
});

describe("使い終える", () => {
  it("作った URL を片付ける", async () => {
    vi.mocked(loadImage).mockResolvedValue(image());
    const revoked = vi.spyOn(URL, "revokeObjectURL");
    const thumbnail = new Thumbnail("i");
    await thumbnail.load();
    const url = thumbnail.url;
    thumbnail.dispose();
    expect(revoked).toHaveBeenCalledExactlyOnceWith(url);
    expect(thumbnail.url).toBeNull();
  });

  it("読んでいる途中に使い終えたら、読めても URL を作らない。その後は読まない", async () => {
    const finish = loadOnDemand();
    const createObjectURL = vi.spyOn(URL, "createObjectURL");
    const thumbnail = new Thumbnail("i");
    const loading = thumbnail.load();
    thumbnail.dispose();
    finish(image());
    await loading;
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(thumbnail.url).toBeNull();

    await thumbnail.load();
    expect(loadImage).toHaveBeenCalledOnce();
  });

  it("出す前に使い終えても、片付けるものがなければ何もしない", () => {
    const revoked = vi.spyOn(URL, "revokeObjectURL");
    new Thumbnail("i").dispose();
    expect(revoked).not.toHaveBeenCalled();
  });
});
