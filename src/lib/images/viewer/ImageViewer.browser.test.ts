import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { memoImage } from "#shared/test/memo";
import { loadImage } from "../load";
import ImageViewer from "./ImageViewer.svelte";
import type { ViewerItem } from "./viewer.svelte";
import { markHistory } from "../../../test/history";
import { webp } from "../../../test/images";

// 画像の読み方は差し替える(1枚の出し方は、ViewerImage・ViewerBlobImage のテストで確かめている)
vi.mock("../load", () => ({ loadImage: vi.fn() }));

const dialog = page.getByRole("dialog", { name: "画像を大きく見る" });
const previous = dialog.getByRole("button", { name: "前の画像" });
const next = dialog.getByRole("button", { name: "次の画像" });
const closeButton = dialog.getByRole("button", { name: "閉じる" });

const images = [memoImage("a"), memoImage("b"), memoImage("c")];
const onclose = vi.fn();
let result: Awaited<ReturnType<typeof render>> | undefined;
let mark: ReturnType<typeof markHistory>;

async function show(start = 0, list: readonly ViewerItem[] = images) {
  result = await render(ImageViewer, { items: list, start, onclose });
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

it("付ける前の画像(書く欄)は、渡した画像をそのまま出し、読み込まない。付いている画像と同じく移れる", async () => {
  const blobs = [webp(), webp()];
  const createObjectURL = vi.spyOn(URL, "createObjectURL");
  await show(
    1,
    blobs.map((blob) => ({ blob })),
  );
  await expect.element(dialog.getByRole("img", { name: "画像2" })).toBeInTheDocument();
  await expect.element(dialog.getByText("2 / 2")).toBeInTheDocument();
  expect(createObjectURL).toHaveBeenCalledWith(blobs[1]);
  await userEvent.click(previous);
  await expect.element(dialog.getByRole("img", { name: "画像1" })).toBeInTheDocument();
  expect(createObjectURL).toHaveBeenCalledWith(blobs[0]);
  expect(loadImage).not.toHaveBeenCalled();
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

// 払う決まり(どれだけ払えば移るか等)は、swipe のテストで確かめている。ここでは、払う所と移る先のつなぎだけ
describe("左右に払う", () => {
  // 払う所(画像の外側。画像が替わっても同じ要素)。画像が出てから探す
  async function swipeArea(): Promise<HTMLElement> {
    await expect.element(dialog.getByRole("img")).toBeInTheDocument();
    return (await dialog.getByRole("img").element()).parentElement!;
  }

  // 1本の指の知らせを送る(押すのは払う所に、動かす・離すのは画面全体に)
  function send(target: EventTarget, type: string, x: number) {
    target.dispatchEvent(
      new PointerEvent(type, {
        pointerId: 1,
        isPrimary: true,
        button: 0,
        clientX: x,
        bubbles: true,
      }),
    );
  }

  // 払う所に、x0 から x1 まで横に払う(速さで移らないよう、ゆっくり)
  async function swipeOn(area: HTMLElement, x0: number, x1: number) {
    send(area, "pointerdown", x0);
    send(window, "pointermove", x1);
    await new Promise((resolve) => setTimeout(resolve, 50));
    send(window, "pointerup", x1);
  }

  it("左へ払うと次の画像、右へ払うと前の画像に移る", async () => {
    await show(1);
    const area = await swipeArea();
    await swipeOn(area, 600, 100);
    await expect.element(dialog.getByRole("img", { name: "画像3" })).toBeInTheDocument();
    await swipeOn(area, 100, 600);
    await expect.element(dialog.getByText("2 / 3")).toBeInTheDocument();
    await swipeOn(area, 100, 600);
    await expect.element(dialog.getByText("1 / 3")).toBeInTheDocument();
  });

  it("端では移らない", async () => {
    await show(0);
    await swipeOn(await swipeArea(), 100, 600);
    await expect.element(dialog.getByText("1 / 3")).toBeInTheDocument();
  });

  it("最後の画像で左へ払うと、端なので指の動きの一部しか動かさない", async () => {
    await show(2);
    const area = await swipeArea();
    send(area, "pointerdown", 300);
    send(window, "pointermove", 210);
    await expect.poll(() => area.style.transform).toBe("translateX(-30px)");
    send(window, "pointerup", 210);
  });

  it("払っている間は、画像を指に付いて動かす", async () => {
    await show(1);
    const area = await swipeArea();
    send(area, "pointerdown", 300);
    send(window, "pointermove", 250);
    await expect.poll(() => area.style.transform).toBe("translateX(-50px)");
    // 払っている間は、指に遅れないよう、戻すときの動きを付けない
    expect(area.classList).not.toContain("transition-transform");
    send(window, "pointerup", 250);
    await expect.poll(() => area.style.transform).toBe("translateX(0px)");
    // 離したら、元の位置へ動いて戻る
    expect(area.classList).toContain("transition-transform");
  });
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
