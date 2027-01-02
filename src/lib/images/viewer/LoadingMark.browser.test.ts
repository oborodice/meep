import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { useFakeTimeouts } from "#shared/test/fake-timeouts";
import { contrastOver } from "../../../test/color";
import { spinner } from "../../../test/placement";
import { centerOf } from "../../../test/point";
import { emulateTouchScreen } from "../../../test/touch";
import { isVisuallyHidden } from "../../../test/visually-hidden";
import IconButton from "../../ui/IconButton.svelte";
import XIcon from "@lucide/svelte/icons/x";
import LoadingMark, { LOADING_DELAY_MS } from "./LoadingMark.svelte";

const region = page.getByRole("status");

// 時計を偽にしてから、読み始める。印の丸は、回る印を置いた要素
async function startLoading() {
  const { container, rerender } = await render(LoadingMark, { loading: false });
  useFakeTimeouts();
  await rerender({ loading: true });
  const mark = () => spinner(container);
  return { container, mark, disc: () => mark()!.parentElement!, rerender };
}

function pass(ms = LOADING_DELAY_MS) {
  vi.advanceTimersByTime(ms);
  flushSync();
}

describe("いつ出すか", () => {
  it("しばらくかかったときだけ印を出し、読み終えたら消す", async () => {
    const { mark, rerender } = await startLoading();
    pass(LOADING_DELAY_MS - 1);
    expect(mark()).toBeNull();
    pass(1);
    expect(mark()).not.toBeNull();
    await rerender({ loading: false });
    expect(mark()).toBeNull();
  });

  it("出す前に読み終えたら、その後も出さない", async () => {
    const { mark, rerender } = await startLoading();
    pass(LOADING_DELAY_MS - 1);
    await rerender({ loading: false });
    pass();
    expect(mark()).toBeNull();
  });

  it.each([
    ["出す前", LOADING_DELAY_MS - 1],
    ["出した後", LOADING_DELAY_MS],
  ])("%sに一度やめて、また読み始めたら、初めから待ち直す", async (_, before) => {
    const { mark, rerender } = await startLoading();
    pass(before);
    await rerender({ loading: false });
    await rerender({ loading: true });
    pass(LOADING_DELAY_MS - 1);
    expect(mark()).toBeNull();
    pass(1);
    expect(mark()).not.toBeNull();
  });
});

it("読み上げには、印と一緒に、前から置いてある囲みで伝える。印は読み上げず、文字は画面に出さない", async () => {
  const { mark } = await startLoading();
  const before = region.element();
  pass(LOADING_DELAY_MS - 1);
  expect(before.textContent.trim()).toBe("");
  pass(1);
  expect(region.element()).toBe(before);
  expect(before.textContent.trim()).toBe("画像を読み込んでいます…");
  expect(isVisuallyHidden(region.getByText("画像を読み込んでいます…").element())).toBe(true);
  expect(mark()!.getAttribute("aria-hidden")).toBe("true");
});

describe("見た目", () => {
  // 大きく見る画面の、画像1枚の枠の代わり(ImageViewer と同じく、位置の基準になり、余白がある)。中に、絵の代わりを敷く
  let picture: HTMLElement;
  beforeEach(() => {
    picture = document.createElement("div");
    picture.style.cssText = "width: 100%; height: 100%";
  });
  async function showOverPicture() {
    const shown = await startLoading();
    shown.container.style.cssText =
      "position: absolute; left: 30px; top: 20px; width: 300px; height: 400px; padding: 52px; box-sizing: border-box";
    shown.container.prepend(picture);
    return shown;
  }

  it("枠の真ん中に重ね、絵を動かさず、押すのも受けない(押す・払う・拡大が、下の絵に届くように)", async () => {
    const { container, disc, mark } = await showOverPicture();
    const before = picture.getBoundingClientRect().toJSON();
    pass();
    expect(picture.getBoundingClientRect().toJSON()).toEqual(before);
    expect(container.scrollHeight).toBe(container.clientHeight);
    const middle = centerOf(container);
    expect(centerOf(disc())).toEqual(middle);
    expect(centerOf(mark()!)).toEqual(middle);
    expect(document.elementFromPoint(middle.x, middle.y)).toBe(picture);
  });

  it.each([
    ["マウスが主の端末(PC)", async () => {}],
    ["指で触る端末(スマホ)", emulateTouchScreen],
  ])("%sで、大きく見る画面のボタンと同じ大きさの丸にする", async (_, device) => {
    await device();
    const button = await render(IconButton, {
      icon: XIcon,
      label: "閉じる",
      size: "md",
      variant: "viewer",
      busy: true,
    });
    const { disc, mark } = await startLoading();
    pass();
    const sizes = (outer: Element, inner: Element) =>
      [outer, inner].map((element) => {
        const { width, height } = element.getBoundingClientRect();
        return { width, height };
      });
    const circle = button.container.querySelector("button")!;
    expect(sizes(disc(), mark()!)).toEqual(sizes(circle, spinner(circle)!));
    expect(parseFloat(getComputedStyle(disc()).borderRadius)).toBeGreaterThanOrEqual(
      disc().getBoundingClientRect().width / 2,
    );
  });

  it.each(["light", "dark"])(
    "%s のテーマで、白い絵の上でも黒い絵の上でも見える(比3以上)",
    async (theme) => {
      document.documentElement.dataset.theme = theme;
      const { disc, mark } = await startLoading();
      pass();
      const { color } = getComputedStyle(mark()!);
      const { backgroundColor } = getComputedStyle(disc());
      for (const under of ["white", "black"])
        expect(contrastOver(color, [under, backgroundColor])).toBeGreaterThanOrEqual(3);
    },
  );
});
