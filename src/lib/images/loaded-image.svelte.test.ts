import { beforeEach, describe, expect, it, vi } from "vitest";
import { OutdatedError, UnauthorizedError } from "#shared/api";
import { silenceErrors } from "#shared/test/console";
import { loadImage } from "./load";
import { LoadedImage } from "./loaded-image.svelte";

// 画像の読み方は差し替える(端末の保存・サーバから読むことは、load の結合テストで確かめている)
vi.mock("./load", () => ({ loadImage: vi.fn() }));

function image(text = "thumb"): Blob {
  return new Blob([text], { type: "image/webp" });
}

// 読み終わるのを、テストから進める形にする
function loadOnDemand() {
  const { promise, resolve } = Promise.withResolvers<Blob | undefined>();
  vi.mocked(loadImage).mockReturnValueOnce(promise);
  return resolve;
}

beforeEach(() => {
  vi.mocked(loadImage).mockReset();
});

describe("読む", () => {
  it("付いているメモと画像の ID で、サムネイルを読み、その URL を作る。出せなかった印は立てない", async () => {
    const blob = image();
    vi.mocked(loadImage).mockResolvedValue(blob);
    const createObjectURL = vi.spyOn(URL, "createObjectURL");
    const loaded = new LoadedImage("a", "i", "thumb");
    expect(loaded.url).toBeNull();

    await loaded.load();
    expect(loadImage).toHaveBeenCalledExactlyOnceWith("a", "i", "thumb");
    expect(createObjectURL).toHaveBeenCalledExactlyOnceWith(blob);
    expect(loaded.url).toBe(createObjectURL.mock.results[0].value);
    expect(loaded.failed).toBe(false);
  });

  it("渡した種類(大きい画像)を読む", async () => {
    vi.mocked(loadImage).mockResolvedValue(image("large"));
    await new LoadedImage("a", "i", "large").load();
    expect(loadImage).toHaveBeenCalledExactlyOnceWith("a", "i", "large");
  });

  it("もう出していれば、読み直さない", async () => {
    vi.mocked(loadImage).mockResolvedValue(image());
    const loaded = new LoadedImage("a", "i", "thumb");
    await loaded.load();
    await loaded.load();
    expect(loadImage).toHaveBeenCalledOnce();
  });

  it("読んでいる途中にまた呼ばれても、重ねて読まない", async () => {
    const finish = loadOnDemand();
    const loaded = new LoadedImage("a", "i", "thumb");
    const first = loaded.load();
    await loaded.load();
    expect(loadImage).toHaveBeenCalledOnce();
    finish(image());
    await first;
    expect(loaded.url).not.toBeNull();
  });
});

describe("出せないとき", () => {
  it("まだサーバにない(undefined)なら出さず、次に呼ばれたら読み直す", async () => {
    vi.mocked(loadImage).mockResolvedValueOnce(undefined).mockResolvedValueOnce(image());
    const loaded = new LoadedImage("a", "i", "thumb");
    await loaded.load();
    expect(loaded.url).toBeNull();
    expect(loaded.failed).toBe(true);
    await loaded.load();
    expect(loaded.url).not.toBeNull();
    expect(loaded.failed).toBe(false);
  });

  it("読み直している間は、読み終えるまで出せなかった印を立てておく(まだ読めないときに、印が消えては出ないように)", async () => {
    vi.mocked(loadImage).mockResolvedValueOnce(undefined);
    const loaded = new LoadedImage("a", "i", "thumb");
    await loaded.load();
    const finish = loadOnDemand();
    const loading = loaded.load();
    expect(loaded.failed).toBe(true);
    finish(image());
    await loading;
    expect(loaded.failed).toBe(false);
  });

  it("読めなかったら(500・通信の失敗等)出さずに記録し、次に呼ばれたら読み直す", async () => {
    const error = silenceErrors();
    const failure = new Error("Failed to fetch image i/thumb (500)");
    vi.mocked(loadImage).mockRejectedValueOnce(failure).mockResolvedValueOnce(image());
    const loaded = new LoadedImage("a", "i", "thumb");
    await loaded.load();
    expect(loaded.url).toBeNull();
    expect(loaded.failed).toBe(true);
    expect(error).toHaveBeenCalledExactlyOnceWith(failure);
    await loaded.load();
    expect(loaded.url).not.toBeNull();
    expect(loaded.failed).toBe(false);
  });

  it.each([
    ["サインインが要る(401)", new UnauthorizedError()],
    ["画面が古い(409)", new OutdatedError()],
  ])("%sなら、出さず、記録もしない(同期の処理が画面に出すため)", async (_, thrown) => {
    const error = silenceErrors();
    vi.mocked(loadImage).mockRejectedValue(thrown);
    const loaded = new LoadedImage("a", "i", "thumb");
    await loaded.load();
    expect(loaded.url).toBeNull();
    expect(loaded.failed).toBe(true);
    expect(error).not.toHaveBeenCalled();
  });
});

describe("読み直しを頼む(retryFailed)", () => {
  it("読めなかった画像にだけ、呼ぶたびに1度ずつ頼む。読めたら、もう頼まない", async () => {
    vi.mocked(loadImage).mockResolvedValueOnce(undefined).mockResolvedValueOnce(image());
    const failed = new LoadedImage("a", "i", "thumb");
    await failed.load();
    vi.mocked(loadImage).mockResolvedValueOnce(image());
    const shown = new LoadedImage("a", "j", "thumb");
    await shown.load();
    const notLoaded = new LoadedImage("a", "k", "thumb");

    LoadedImage.retryFailed();
    expect([failed.retries, shown.retries, notLoaded.retries]).toEqual([1, 0, 0]);
    LoadedImage.retryFailed();
    expect(failed.retries).toBe(2);

    await failed.load();
    LoadedImage.retryFailed();
    expect(failed.retries).toBe(2);
  });

  it("使い終えたものには頼まない", async () => {
    vi.mocked(loadImage).mockResolvedValueOnce(undefined);
    const loaded = new LoadedImage("a", "i", "thumb");
    await loaded.load();
    loaded.dispose();
    LoadedImage.retryFailed();
    expect(loaded.retries).toBe(0);
  });
});

describe("使い終える", () => {
  it("作った URL を片付ける", async () => {
    vi.mocked(loadImage).mockResolvedValue(image());
    const revoked = vi.spyOn(URL, "revokeObjectURL");
    const loaded = new LoadedImage("a", "i", "thumb");
    await loaded.load();
    const url = loaded.url;
    loaded.dispose();
    expect(revoked).toHaveBeenCalledExactlyOnceWith(url);
    expect(loaded.url).toBeNull();
  });

  it("読んでいる途中に使い終えたら、読めても URL を作らない。その後は読まない", async () => {
    const finish = loadOnDemand();
    const createObjectURL = vi.spyOn(URL, "createObjectURL");
    const loaded = new LoadedImage("a", "i", "thumb");
    const loading = loaded.load();
    loaded.dispose();
    finish(image());
    await loading;
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(loaded.url).toBeNull();
    expect(loaded.failed).toBe(false);

    await loaded.load();
    expect(loadImage).toHaveBeenCalledOnce();
  });

  it("出す前に使い終えても、片付けるものがなければ何もしない", () => {
    const revoked = vi.spyOn(URL, "revokeObjectURL");
    new LoadedImage("a", "i", "thumb").dispose();
    expect(revoked).not.toHaveBeenCalled();
  });
});
