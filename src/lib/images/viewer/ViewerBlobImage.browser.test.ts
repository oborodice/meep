import { expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import ViewerBlobImage from "./ViewerBlobImage.svelte";
import { webp } from "../../../test/images";

const image = page.getByRole("img", { name: "画像1" });

it("渡した画像を、名前を付けてそのまま出す(読み込まない)", async () => {
  const blob = webp();
  const createObjectURL = vi.spyOn(URL, "createObjectURL");
  await render(ViewerBlobImage, { blob, label: "画像1", current: true });
  expect(createObjectURL).toHaveBeenCalledExactlyOnceWith(blob);
  await expect.element(image).toHaveAttribute("src", createObjectURL.mock.results[0].value);
  // マウスで払うときに、画像そのものを運ぶ動きにならないように(添付した画像と同じ)
  await expect.element(image).toHaveAttribute("draggable", "false");
});

it("今見ている画像でなければ(前後の画像)、読み上げない。見ている画像になったら読み上げる", async () => {
  const { rerender } = await render(ViewerBlobImage, {
    blob: webp(),
    label: "画像1",
    current: false,
  });
  await expect.element(page.getByAltText("画像1")).toBeInTheDocument();
  await expect.element(image).not.toBeInTheDocument();
  await rerender({ current: true });
  await expect.element(image).toBeInTheDocument();
});

it("消えるときに、作った URL を片付ける", async () => {
  const createObjectURL = vi.spyOn(URL, "createObjectURL");
  const revoked = vi.spyOn(URL, "revokeObjectURL");
  const { unmount } = await render(ViewerBlobImage, {
    blob: webp(),
    label: "画像1",
    current: true,
  });
  expect(revoked).not.toHaveBeenCalled();
  unmount();
  expect(revoked).toHaveBeenCalledExactlyOnceWith(createObjectURL.mock.results[0].value);
});
