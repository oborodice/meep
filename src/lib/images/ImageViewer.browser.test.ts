import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { memoImage } from "#shared/test/memo";
import { loadImage } from "./load";
import ImageViewer from "./ImageViewer.svelte";
import { markHistory } from "../../test/history";
import { webp } from "../../test/images";

// 画像の読み方は差し替える(1枚の出し方は、ViewerImage のテストで確かめている)
vi.mock("./load", () => ({ loadImage: vi.fn() }));

const dialog = page.getByRole("dialog", { name: "画像を大きく見る" });
const previous = dialog.getByRole("button", { name: "前の画像" });
const next = dialog.getByRole("button", { name: "次の画像" });
const closeButton = dialog.getByRole("button", { name: "閉じる" });

const images = [memoImage("a"), memoImage("b"), memoImage("c")];
const onclose = vi.fn();
let result: Awaited<ReturnType<typeof render>> | undefined;
let mark: ReturnType<typeof markHistory>;

async function show(start = 0, list = images) {
  result = await render(ImageViewer, { images: list, start, onclose });
}

beforeEach(() => {
  vi.mocked(loadImage).mockReset();
  vi.mocked(loadImage).mockImplementation(async () => webp());
  onclose.mockClear();
  mark = markHistory();
});

afterEach(async () => {
  // 閉じずに消す(履歴の印は、消えるときに戻す)
  result?.unmount();
  result = undefined;
  await mark.settled();
});

it("画面いっぱいに開き、始めの画像と、何枚目かを出す", async () => {
  await show(1);
  await expect.element(dialog).toBeVisible();
  await expect.element(dialog.getByRole("img", { name: "画像2" })).toBeInTheDocument();
  await expect.element(dialog.getByText("2 / 3")).toBeInTheDocument();
  expect(loadImage).toHaveBeenCalledWith("b", "large");
});

it("前へ・次へで移る。端では押せない", async () => {
  await show(0);
  await expect.element(previous).toBeDisabled();
  await userEvent.click(next);
  await expect.element(dialog.getByRole("img", { name: "画像2" })).toBeInTheDocument();
  await userEvent.click(next);
  await expect.element(dialog.getByText("3 / 3")).toBeInTheDocument();
  await expect.element(next).toBeDisabled();
  await userEvent.click(previous);
  await expect.element(dialog.getByText("2 / 3")).toBeInTheDocument();
});

it("移ったら、次の画像を読み、前の画像で作った URL を片付ける", async () => {
  const createObjectURL = vi.spyOn(URL, "createObjectURL");
  const revoked = vi.spyOn(URL, "revokeObjectURL");
  await show(0);
  // 1枚目は、サムネイルと大きい画像の2つの URL を作る
  await expect.poll(() => createObjectURL).toHaveBeenCalledTimes(2);
  const first = createObjectURL.mock.results.map(({ value }) => value);
  await userEvent.click(next);
  await expect.poll(() => loadImage).toHaveBeenCalledWith("b", "large");
  expect(revoked.mock.calls.map(([url]) => url).sort()).toEqual(first.sort());
  await expect.poll(() => createObjectURL).toHaveBeenCalledTimes(4);
  await expect
    .element(dialog.getByRole("img", { name: "画像2" }))
    .toHaveAttribute(
      "src",
      expect.toBeOneOf(createObjectURL.mock.results.slice(2).map(({ value }) => value)),
    );
});

it("矢印キーでも移る。端より先には行かない", async () => {
  await show(1);
  await expect.element(dialog).toBeVisible();
  await userEvent.keyboard("{ArrowLeft}");
  await expect.element(dialog.getByRole("img", { name: "画像1" })).toBeInTheDocument();
  await userEvent.keyboard("{ArrowLeft}");
  await expect.element(dialog.getByText("1 / 3")).toBeInTheDocument();
  await userEvent.keyboard("{ArrowRight}");
  await expect.element(dialog.getByRole("img", { name: "画像2" })).toBeInTheDocument();
  await userEvent.keyboard("{ArrowRight}{ArrowRight}");
  await expect.element(dialog.getByText("3 / 3")).toBeInTheDocument();
});

it("1枚だけなら、前へ・次へを出さない", async () => {
  await show(0, [memoImage("a")]);
  await expect.element(dialog.getByText("1 / 1")).toBeInTheDocument();
  await expect.element(previous).not.toBeInTheDocument();
  await expect.element(next).not.toBeInTheDocument();
});

// 閉じたかは、呼んだ側が消す前に見る(消すのは呼んだ側のため、ここでは onclose を呼ぶだけで消えない)
async function expectClosed() {
  await expect.poll(() => onclose).toHaveBeenCalledOnce();
  await expect.element(dialog).not.toBeInTheDocument();
  await mark.settled();
}

it("「閉じる」で閉じ、履歴の印を戻して、1回知らせる", async () => {
  await show();
  await userEvent.click(closeButton);
  await expectClosed();
});

it("閉じたら、選択を開く前の場所に戻す", async () => {
  const input = document.createElement("input");
  document.body.append(input);
  input.focus();
  await show();
  await expect.element(closeButton).toHaveFocus();
  await userEvent.click(closeButton);
  await expect.poll(() => onclose).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(input);
  input.remove();
});

it("Esc で閉じ、履歴の印を戻して、1回知らせる", async () => {
  await show();
  await expect.element(dialog).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expectClosed();
});

it("スマホの「戻る」で閉じ、1回知らせる(さらには戻らない)", async () => {
  await show();
  const back = vi.spyOn(history, "back");
  back.mockClear();
  history.back();
  await expectClosed();
  expect(back).toHaveBeenCalledOnce();
  back.mockRestore();
});

it("閉じずに消えたら、足した履歴の印を戻す(閉じるようには知らせない)", async () => {
  await show();
  expect(history.state).not.toEqual(mark.state);
  result!.unmount();
  result = undefined;
  await mark.settled();
  expect(onclose).not.toHaveBeenCalled();
});
