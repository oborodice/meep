import { beforeEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { MAX_IMAGES } from "#shared/image";
import { Attachments } from "./attachments.svelte";
import ImagePicker from "./ImagePicker.svelte";
import { resizeImage } from "../resize";
import { imageFile, resizeByName } from "../../../test/images";
import { pickFiles } from "../../../test/pick-files";
import { focusedOutsideInput } from "../../../test/outside-input";

// 縮める処理は差し替える(縮めている間の表示を確かめるため。縮めることは、resize のテストで確かめている)
vi.mock("../resize", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../resize")>()),
  resizeImage: vi.fn(),
}));

const attachButton = page.getByRole("button", { name: "画像を添付" });
const fileInput = page.getByLabelText("添付する画像のファイル");

async function show(attachments = new Attachments()) {
  const onpick = vi.fn<(files: File[]) => void>();
  await render(ImagePicker, { attachments, onpick });
  return { onpick };
}

beforeEach(() => {
  vi.mocked(resizeImage).mockReset();
  vi.mocked(resizeImage).mockImplementation(resizeByName);
});

it("選んだファイルを、選んだ順に渡し、同じファイルをもう一度選べるよう欄を空にする", async () => {
  const { onpick } = await show();
  await userEvent.upload(fileInput, [imageFile("a"), imageFile("b")]);
  expect(onpick.mock.calls.map(([files]) => files.map(({ name }) => name))).toEqual([["a", "b"]]);
  expect((fileInput.element() as HTMLInputElement).value).toBe("");
});

it("ファイルを選んでいる間にボタンごと消えても、選んだファイルを渡す(黙って捨てないように)", async () => {
  const onpick = vi.fn<(files: File[]) => void>();
  const { unmount } = await render(ImagePicker, { attachments: new Attachments(), onpick });
  const input = fileInput.element() as HTMLInputElement;
  unmount();
  pickFiles(input, [imageFile("a")]);
  expect(onpick.mock.calls.map(([files]) => files.map(({ name }) => name))).toEqual([["a"]]);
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
  await show();
  const textarea = focusedOutsideInput("textarea");
  await userEvent.click(attachButton);
  expect(document.activeElement).toBe(textarea);
});

it("縮めている間も、続けて選べる", async () => {
  vi.mocked(resizeImage).mockReturnValue(new Promise(() => {}));
  const attachments = new Attachments();
  const { onpick } = await show(attachments);
  void attachments.add([imageFile("a")]);
  await expect.element(attachButton).toHaveAttribute("aria-disabled", "false");
  await expect.element(fileInput).toBeEnabled();
  await userEvent.upload(fileInput, [imageFile("b")]);
  expect(onpick.mock.calls.map(([files]) => files.map(({ name }) => name))).toEqual([["b"]]);
});

it(`上限(${MAX_IMAGES}枚)に達していれば、選べない`, async () => {
  await show(new Attachments(() => MAX_IMAGES));
  await expect.element(attachButton).toHaveAttribute("aria-disabled", "true");
  await expect.element(fileInput).toBeDisabled();
});

it.each([
  ["マウス", () => attachButton.click({ force: true })],
  [
    "キーボード",
    async () => {
      await userEvent.tab();
      await userEvent.keyboard("{Enter}");
    },
  ],
])(
  "上限に達しているときに%sで押すと、ファイルを選ぶ欄は開かず、上限を知らせる",
  async (_, press) => {
    const attachments = new Attachments(() => MAX_IMAGES);
    await show(attachments);
    const opened = vi.spyOn(fileInput.element() as HTMLInputElement, "click");
    await press();
    expect(attachments.errors).toEqual([`画像は1つのメモに${MAX_IMAGES}枚が上限です。`]);
    expect(opened).not.toHaveBeenCalled();
  },
);
