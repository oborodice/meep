import { beforeEach, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { loadImage } from "../../images/load";
import CardThumbnail from "./CardThumbnail.svelte";
import { nextFrame } from "../../../test/frame";
import { webp } from "../../../test/images";
import { scrollPageTo, spaceAbove } from "../../../test/scroll";

// 画像の読み方は差し替える(読めない・サインインが要るときの扱いは、LoadedImage のユニットテストで確かめている)
vi.mock("../../images/load", () => ({ loadImage: vi.fn() }));

const thumbnail = page.getByRole("img", { name: "画像1" });

function show() {
  return render(CardThumbnail, { id: "i", label: "画像1" });
}

beforeEach(() => {
  vi.mocked(loadImage).mockReset();
  vi.mocked(loadImage).mockImplementation(async () => webp());
});

it("サムネイルを読んで、名前を付けて出す", async () => {
  await show();
  await expect.element(thumbnail).toBeInTheDocument();
  expect(loadImage).toHaveBeenCalledExactlyOnceWith("i", "thumb");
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

it("消えたら、出した URL を片付ける", async () => {
  const revoked = vi.spyOn(URL, "revokeObjectURL");
  const { unmount } = await show();
  await expect.element(thumbnail).toBeInTheDocument();
  const url = thumbnail.element().getAttribute("src");
  unmount();
  expect(revoked).toHaveBeenCalledExactlyOnceWith(url);
});
