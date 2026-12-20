import { beforeEach, describe, expect, it, vi } from "vitest";
import { silenceErrors } from "#shared/test/console";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { loadImage } from "../../images/load";
import { LoadedImage } from "../../images/loaded-image.svelte";
import CardThumbnail from "./CardThumbnail.svelte";
import { nextFrame } from "../../../test/frame";
import { webp } from "../../../test/images";
import { scrollPageTo, spaceAbove } from "../../../test/scroll";
import { quietPeriod } from "../../../test/wait";

// 画像の読み方は差し替える(読めない・サインインが要るときの扱いは、LoadedImage のユニットテストで確かめている)
vi.mock("../../images/load", () => ({ loadImage: vi.fn() }));

// 名前は全体で比べる(読めなかった印の名前「画像1を読み込めませんでした」にも当たらないように)
const thumbnail = page.getByRole("img", { name: "画像1", exact: true });
const lost = page.getByRole("img", { name: "画像1を読み込めませんでした" });

function show() {
  return render(CardThumbnail, { memoId: "m", id: "i", label: "画像1" });
}

beforeEach(() => {
  vi.mocked(loadImage).mockReset();
  vi.mocked(loadImage).mockImplementation(async () => webp());
});

it("付いているメモと画像の ID でサムネイルを読んで、名前を付けて出す", async () => {
  await show();
  await expect.element(thumbnail).toBeInTheDocument();
  expect(loadImage).toHaveBeenCalledExactlyOnceWith("m", "i", "thumb");
});

it("読み終えるまでは、何も出さない", async () => {
  vi.mocked(loadImage).mockImplementation(() => new Promise(() => {}));
  await show();
  await expect.poll(() => loadImage).toHaveBeenCalledOnce();
  await expect.element(page.getByRole("img")).not.toBeInTheDocument();
});

it("画面から遠い所にあれば、近づくまで読まない", async () => {
  spaceAbove(3);
  await show();
  await nextFrame();
  expect(loadImage).not.toHaveBeenCalled();
  scrollPageTo(window.innerHeight * 3);
  await expect.poll(() => loadImage).toHaveBeenCalledOnce();
});

it("画面の下の端から1画面分の所までなら、画面に入る前に読む", async () => {
  spaceAbove(1.5);
  await show();
  await expect.element(thumbnail).toBeInTheDocument();
});

it("まだなかった画像は、離れてまた近づいたら読み直す", async () => {
  vi.mocked(loadImage).mockResolvedValueOnce(undefined);
  spaceAbove(3);
  await show();
  scrollPageTo(window.innerHeight * 3);
  await expect.poll(() => loadImage).toHaveBeenCalledOnce();
  await expect.element(thumbnail).not.toBeInTheDocument();

  scrollPageTo(0);
  await nextFrame();
  scrollPageTo(window.innerHeight * 3);
  await expect.element(thumbnail).toBeInTheDocument();
  expect(loadImage).toHaveBeenCalledTimes(2);
});

describe("読めなかったとき", () => {
  it("サーバにもなければ、読み終えてから、壊れた画像の印を名前を付けて出す(読む前・読んでいる間は出さない)", async () => {
    const { promise, resolve } = Promise.withResolvers<Blob | undefined>();
    vi.mocked(loadImage).mockReturnValueOnce(promise);
    await show();
    await expect.poll(() => loadImage).toHaveBeenCalledOnce();
    await nextFrame();
    expect(lost.query()).toBeNull();
    resolve(undefined);
    await expect.element(lost).toBeInTheDocument();
    expect(thumbnail.query()).toBeNull();
  });

  it("通信の失敗等でも、同じ印を出す", async () => {
    silenceErrors();
    vi.mocked(loadImage).mockRejectedValueOnce(new Error("Failed to fetch"));
    await show();
    await expect.element(lost).toBeInTheDocument();
  });

  it("後で届いたら、離れてまた近づいたときに、印を本物の画像に替える", async () => {
    vi.mocked(loadImage).mockResolvedValueOnce(undefined);
    spaceAbove(3);
    await show();
    scrollPageTo(window.innerHeight * 3);
    await expect.element(lost).toBeInTheDocument();

    scrollPageTo(0);
    await nextFrame();
    scrollPageTo(window.innerHeight * 3);
    await expect.element(thumbnail).toBeInTheDocument();
    expect(lost.query()).toBeNull();
  });

  it("読み直しを頼まれたら(受け取れた後等)、画面から離れなくても読み直し、届いていれば本物の画像に替える", async () => {
    vi.mocked(loadImage).mockResolvedValueOnce(undefined);
    await show();
    await expect.element(lost).toBeInTheDocument();

    LoadedImage.retryFailed();
    await expect.element(thumbnail).toBeInTheDocument();
    expect(loadImage).toHaveBeenCalledTimes(2);
  });

  it("まだ届いていなければ、頼まれた1回につき1度だけ読み直す(読み続けない)", async () => {
    vi.mocked(loadImage).mockResolvedValue(undefined);
    await show();
    await expect.element(lost).toBeInTheDocument();

    LoadedImage.retryFailed();
    await expect.poll(() => loadImage).toHaveBeenCalledTimes(2);
    await quietPeriod();
    expect(loadImage).toHaveBeenCalledTimes(2);
    await expect.element(lost).toBeInTheDocument();
  });

  it("画面から遠ければ、頼まれても読み直さない(近づいたときに読む)", async () => {
    vi.mocked(loadImage).mockResolvedValueOnce(undefined);
    spaceAbove(3);
    await show();
    scrollPageTo(window.innerHeight * 3);
    await expect.element(lost).toBeInTheDocument();
    scrollPageTo(0);
    await nextFrame();

    LoadedImage.retryFailed();
    await quietPeriod();
    expect(loadImage).toHaveBeenCalledOnce();
  });

  it("名前のない画像(「+N」の後ろに薄く出す)には、印を出さない", async () => {
    vi.mocked(loadImage).mockResolvedValueOnce(undefined);
    const { container } = await render(CardThumbnail, { memoId: "m", id: "i", label: "" });
    await expect.poll(() => loadImage).toHaveBeenCalledOnce();
    await nextFrame();
    expect(container.querySelector("svg")).toBeNull();
  });
});

it("消えたら、出した URL を片付ける", async () => {
  const revoked = vi.spyOn(URL, "revokeObjectURL");
  const { unmount } = await show();
  await expect.element(thumbnail).toBeInTheDocument();
  const url = thumbnail.element().getAttribute("src");
  unmount();
  expect(revoked).toHaveBeenCalledExactlyOnceWith(url);
});
