import { beforeEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { MAX_IMAGES } from "#shared/image";
import { Attachments } from "./attachments.svelte";
import ImagePicker from "./ImagePicker.svelte";
import { resizeImage, type ResizedImage } from "../resize";
import { resized } from "../../../test/images";

// 縮める処理は差し替える(縮めている間の表示を確かめるため。縮めることは、resize のテストで確かめている)
vi.mock("../resize", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../resize")>()),
  resizeImage: vi.fn(),
}));

const attachButton = page.getByRole("button", { name: "画像を添付" });
const fileInput = page.getByLabelText("添付する画像のファイル");
const status = page.getByRole("status");

function file(name: string): File {
  return new File([""], name, { type: "image/png" });
}

async function show(attachments = new Attachments()) {
  const onpick = vi.fn<(files: File[]) => void>();
  await render(ImagePicker, { attachments, onpick });
  return { onpick };
}

beforeEach(() => {
  vi.mocked(resizeImage).mockReset();
  vi.mocked(resizeImage).mockImplementation(async (f) => resized((f as File).name));
});

it("選んだファイルを、選んだ順に渡し、同じファイルをもう一度選べるよう欄を空にする", async () => {
  const { onpick } = await show();
  await userEvent.upload(fileInput, [file("a"), file("b")]);
  expect(onpick.mock.calls.map(([files]) => files.map(({ name }) => name))).toEqual([["a", "b"]]);
  expect((fileInput.element() as HTMLInputElement).value).toBe("");
});

it("画像のアイコンのボタンで、読み上げとマウスを重ねたときに「画像を添付」と伝える", async () => {
  await show();
  await expect.element(attachButton).toHaveAttribute("title", "画像を添付");
  await expect.element(attachButton).toHaveTextContent("");
});

it("「画像を添付」は、キーボードでも押せ、ファイルを選ぶ欄を開く", async () => {
  await show();
  const opened = vi.spyOn(fileInput.element() as HTMLInputElement, "click");
  await userEvent.tab();
  await expect.element(attachButton).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  expect(opened).toHaveBeenCalledOnce();
});

it("押しても、入力欄から選択を移さない(カードでは、入力欄から離れるとボタンごと隠れるため)", async () => {
  const textarea = document.body.appendChild(document.createElement("textarea"));
  try {
    await show();
    textarea.focus();
    await userEvent.click(attachButton);
    expect(document.activeElement).toBe(textarea);
  } finally {
    textarea.remove();
  }
});

it("縮めている間は、選べず、ボタンのアイコンを回る印に替え、縮めていると読み上げに伝える(文字は見せない)。縮め終えたら戻る", async () => {
  let finish!: (image: ResizedImage) => void;
  vi.mocked(resizeImage).mockReturnValue(new Promise((resolve) => (finish = resolve)));
  const attachments = new Attachments();
  await show(attachments);
  const adding = attachments.add([file("a")]);
  await expect.element(status).toHaveTextContent("画像を縮小しています…");
  expect(status.element().getBoundingClientRect().width).toBeLessThanOrEqual(1);
  expect(attachButton.element().querySelector(".loading")).not.toBeNull();
  expect(attachButton.element().querySelector("svg")).toBeNull();
  await expect.element(attachButton).toBeDisabled();
  await expect.element(fileInput).toBeDisabled();

  finish(resized("a"));
  await adding;
  await expect.element(status).not.toBeInTheDocument();
  expect(attachButton.element().querySelector(".loading")).toBeNull();
  expect(attachButton.element().querySelector("svg")).not.toBeNull();
  await expect.element(attachButton).toBeEnabled();
  await expect.element(fileInput).toBeEnabled();
});

it(`上限(${MAX_IMAGES}枚)に達していれば、選べない`, async () => {
  await show(new Attachments(() => MAX_IMAGES));
  await expect.element(attachButton).toBeDisabled();
  await expect.element(fileInput).toBeDisabled();
});
