import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import type { MemoImage } from "#shared/image";
import { memoImage } from "#shared/test/memo";
import { loadImage } from "../../images/load";
import CardThumbnails, { THUMBNAIL_SLOTS } from "./CardThumbnails.svelte";
import { webp } from "../../../test/images";

// 画像の読み方は差し替える(1枚の読み方・出し方は、CardThumbnail のテストで確かめている)
vi.mock("../../images/load", () => ({ loadImage: vi.fn() }));

function images(count: number): MemoImage[] {
  return Array.from({ length: count }, (_, i) => memoImage(`i${i}`));
}

const list = page.getByRole("list", { name: "付いている画像" });
const thumbnails = list.getByRole("img");

beforeEach(() => {
  vi.mocked(loadImage).mockReset();
  vi.mocked(loadImage).mockImplementation(async () => webp());
});

it("画像がなければ、何も出さない", async () => {
  await render(CardThumbnails, { images: [] });
  await expect.element(list).not.toBeInTheDocument();
});

it(`${THUMBNAIL_SLOTS}枚までは、付けた順に全部出す`, async () => {
  await render(CardThumbnails, { images: images(THUMBNAIL_SLOTS) });
  await expect.poll(() => thumbnails.all()).toHaveLength(THUMBNAIL_SLOTS);
  await expect.element(thumbnails.nth(0)).toHaveAccessibleName("画像1");
  await expect
    .element(thumbnails.nth(THUMBNAIL_SLOTS - 1))
    .toHaveAccessibleName(`画像${THUMBNAIL_SLOTS}`);
  // 読み始める順は、枠が見えたと知らせる順で、決まっていない(どの種類を読むかは、CardThumbnail のテスト)
  const read = vi.mocked(loadImage).mock.calls.map(([id]) => id);
  expect(read.sort()).toEqual(images(THUMBNAIL_SLOTS).map(({ id }) => id));
  await expect.element(list.getByText(/^\+/)).not.toBeInTheDocument();
});

it(`${THUMBNAIL_SLOTS + 1}枚からは、${THUMBNAIL_SLOTS - 1}枚と、残りの枚数(+N)を出す。残りは読まない`, async () => {
  await render(CardThumbnails, { images: images(THUMBNAIL_SLOTS + 1) });
  await expect.poll(() => thumbnails.all()).toHaveLength(THUMBNAIL_SLOTS - 1);
  await expect.element(list.getByRole("listitem", { name: "ほかに2枚" })).toHaveTextContent("+2");
  expect(loadImage).toHaveBeenCalledTimes(THUMBNAIL_SLOTS - 1);
});

it("読み終えるまでは、空の枠を出す", async () => {
  vi.mocked(loadImage).mockImplementation(() => new Promise(() => {}));
  await render(CardThumbnails, { images: images(2) });
  await expect.poll(() => loadImage).toHaveBeenCalledTimes(2);
  expect(list.getByRole("listitem").all()).toHaveLength(2);
  expect(thumbnails.all()).toHaveLength(0);
});

it("付いている画像が変わったら(ほかの端末で外した・付けた)、残った画像はそのまま出し、新しい画像だけを読む。外した画像の URL は片付ける", async () => {
  // 画像ごとに別の Blob を返し、URL を作ったときに渡された Blob から、どの画像の URL かを引く(読み終える順は決まっていない)
  const blobs = new Map<string, Blob>();
  vi.mocked(loadImage).mockImplementation(async (id) => {
    const blob = webp();
    blobs.set(id, blob);
    return blob;
  });
  const createObjectURL = vi.spyOn(URL, "createObjectURL");
  const revoked = vi.spyOn(URL, "revokeObjectURL");
  const urlOf = (id: string) =>
    createObjectURL.mock.results[
      createObjectURL.mock.calls.findIndex(([blob]) => blob === blobs.get(id))
    ].value;
  const [a, b, c] = images(3);
  const { rerender } = await render(CardThumbnails, { images: [a, b] });
  await expect.poll(() => thumbnails.all()).toHaveLength(2);

  // 1枚目を外し、新しい画像を後ろに付ける
  await rerender({ images: [b, c] });
  await expect.poll(() => loadImage).toHaveBeenCalledTimes(3);
  expect(loadImage).toHaveBeenLastCalledWith(c.id, "thumb");
  await expect.element(thumbnails.nth(1)).toBeInTheDocument();
  await expect.element(thumbnails.nth(0)).toHaveAttribute("src", urlOf(b.id));
  await expect.element(thumbnails.nth(0)).toHaveAccessibleName("画像1");
  await expect.element(thumbnails.nth(1)).toHaveAttribute("src", urlOf(c.id));
  expect(revoked).toHaveBeenCalledExactlyOnceWith(urlOf(a.id));
});

describe("外せるとき(カードを選んでいる間)", () => {
  it("全部の画像を並べ(「+N」にまとめない)、1枚ずつ「×」を出す", async () => {
    await render(CardThumbnails, { images: images(THUMBNAIL_SLOTS + 2), onremove: vi.fn() });
    await expect.poll(() => thumbnails.all()).toHaveLength(THUMBNAIL_SLOTS + 2);
    await expect.element(list.getByText(/^\+/)).not.toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: `画像${THUMBNAIL_SLOTS + 2}を外す` }))
      .toBeInTheDocument();
  });

  it("「×」を押すと、その画像の ID を渡す", async () => {
    const onremove = vi.fn();
    await render(CardThumbnails, { images: images(3), onremove });
    await userEvent.click(page.getByRole("button", { name: "画像2を外す" }));
    expect(onremove).toHaveBeenCalledExactlyOnceWith("i1");
  });

  it("外せないとき(onremove を渡さない)は、「×」を出さない", async () => {
    await render(CardThumbnails, { images: images(2) });
    await expect.poll(() => thumbnails.all()).toHaveLength(2);
    await expect.element(page.getByRole("button")).not.toBeInTheDocument();
  });
});
