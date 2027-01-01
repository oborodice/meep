import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { MAX_IMAGES } from "#shared/image";
import { loadImage } from "../load";
import { saveImage } from "./save-image";
import ImageViewer from "./ImageViewer.svelte";
import { SLOP_PX } from "./swipe.svelte";
import type { ViewerItem } from "./viewer.svelte";
import { markHistory } from "../../../test/history";
import { webp } from "../../../test/images";
import {
  chromium,
  FAST_ANIMATIONS,
  holdAnimations,
  emulateMedia,
  normalSpeedAnimations,
  setAnimationSpeed,
} from "../../../test/chromium";
import { inWindow } from "../../../test/point";
import { contrastWithBackground } from "../../../test/color";
import { animationsDone, quietPeriod } from "../../../test/wait";
import { allowFocusLoss } from "../../../test/focus-guard";
import { focusStandIn } from "../../../test/stand-in";
import { focusedOutsideInput } from "../../../test/outside-input";
import { fakeSyncStatus, resetSyncStatus } from "../../../test/fake-sync-status.svelte";
import { overlaps } from "../../../test/overlaps";
import { tooltipText } from "../../../test/tooltip";
import { isVisuallyHidden } from "../../../test/visually-hidden";
import { setBrowserTextSize } from "../../../test/text-size";
import { emulateTouchScreen, swipeDownByTouch } from "../../../test/touch";
import { setViewport } from "../../../test/viewport";

// 画面が古いか
vi.mock("../../sync/sync-status.svelte", async () => ({
  syncStatus: (await import("../../../test/fake-sync-status.svelte")).fakeSyncStatus,
}));
// 画像の読み方は差し替える(1枚の出し方は、ViewerImage・ViewerBlobImage のテストで確かめている)
vi.mock("../load", () => ({ loadImage: vi.fn() }));
// 保存の仕方は差し替える(本当には落とさない。保存の仕方は save-image のテストで確かめている)
vi.mock("./save-image", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./save-image")>()),
  saveImage: vi.fn(async () => {}),
}));

// Chromium の操作の窓口(CDP)のうち、使う分(端末の明るい・暗いの設定をまねる)
const dialog = page.getByRole("dialog", { name: "画像の拡大表示" });
const previous = dialog.getByRole("button", { name: "前の画像" });
const next = dialog.getByRole("button", { name: "次の画像" });
const closeButton = dialog.getByRole("button", { name: "閉じる" });
const downloadButton = dialog.getByRole("button", { name: "ダウンロード" });

// メモに添付した画像(どれも同じメモに付いている)
const item = (id: string): ViewerItem => ({ memoId: "m", id });
const images = [item("a"), item("b"), item("c")];
const onclose = vi.fn();
let result: Awaited<ReturnType<typeof render>> | undefined;
let mark: ReturnType<typeof markHistory>;

async function show(start = 0, list: readonly ViewerItem[] = images) {
  result = await render(ImageViewer, { items: list, start, onclose });
}

// 開いたボタンの代わり。閉じたら、ブラウザがここへ選択を戻す(アプリでは、押したサムネイル)
beforeEach(() => {
  focusStandIn();
});

beforeEach(() => {
  resetSyncStatus();
  vi.mocked(loadImage).mockReset();
  vi.mocked(loadImage).mockImplementation(async () => webp());
  mark = markHistory();
});

// 閉じずに消えた後、履歴の印が戻るのを待つ(消すのは、この afterEach より先に動く src/test/browser-setup.ts の片付け)
afterEach(async () => {
  await mark.settled();
});

// 画像を横に並べた帯(払う・移ると、横に動く)と、その外の、払う所・押すと閉じる所(画面いっぱい。移っても同じ要素)。画像が出てから探す
function strip(): HTMLElement {
  return dialog.element().querySelector("img")!.parentElement!.parentElement!;
}
function imageArea(): HTMLElement {
  return strip().parentElement!;
}

// 置いてある画像(前後の画像は読み上げないため、名前ではなく代わりの文で探す)
const drawn = (n: number) => dialog.getByAltText(`画像${n}`, { exact: true });
const resumeAnimations = () => setAnimationSpeed(FAST_ANIMATIONS);

// 画像の、画面の左からの位置(px)
const leftOf = (n: number) => () => Math.round(drawn(n).element().getBoundingClientRect().left);

it("画面いっぱいに開き、始めの画像と、何枚目かを出す", async () => {
  await show(1);
  await expect.element(dialog).toBeVisible();
  await expect.element(dialog.getByRole("img", { name: "画像2" })).toBeInTheDocument();
  await expect.element(dialog.getByText("2 / 3")).toBeInTheDocument();
  // 付いているメモも渡しているか。保存のボタンも大きい画像を読むため、サムネイルで確かめる
  expect(loadImage).toHaveBeenCalledWith("m", "b", "thumb");
});

it("画面が古くなったら閉じ、開いたボタンを選び直す(開いた所ごと止まり、閉じた後に選択を戻せなくなるため)", async () => {
  const opener = focusStandIn();
  await show();
  await expect.element(dialog).toBeVisible();
  fakeSyncStatus.outdated = true;
  await expect.poll(() => onclose).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(opener);
});

it("何枚目かは、見た目は「n / m」で出し、読み上げの囲みに入れて、移ったら「n枚目（全m枚）」と読み上げる", async () => {
  await show(0);
  // 画像を読んでいることを伝える囲みも、画像ごとにある
  const counter = dialog.getByRole("status").filter({ hasText: "/ 3" });
  await expect.element(counter.getByText("1 / 3")).toBeVisible();
  await expect.element(counter.getByText("1 / 3")).toHaveAttribute("aria-hidden", "true");
  expect(isVisuallyHidden(counter.getByText("1枚目（全3枚）").element())).toBe(true);
  await userEvent.click(next);
  await expect.element(counter.getByText("2 / 3")).toBeVisible();
  expect(isVisuallyHidden(counter.getByText("2枚目（全3枚）").element())).toBe(true);
});

it("開いたら、何枚目かを読み上げる(dialog の説明)", async () => {
  await show(1);
  await expect.element(dialog).toHaveAccessibleDescription("2枚目（全3枚）");
  await userEvent.click(next);
  await expect.element(dialog).toHaveAccessibleDescription("3枚目（全3枚）");
});

// 渡した画像の出し方は、ViewerBlobImage のテストで確かめている
it("付ける前の画像(書く欄)は、渡した画像を出し、読み込まない。添付した画像と同じく移れる", async () => {
  await show(1, [{ blob: webp() }, { blob: webp() }]);
  await expect.element(dialog.getByRole("img", { name: "画像2" })).toBeInTheDocument();
  // 前の画像も置くが、読み上げない
  await expect.element(drawn(1)).toBeInTheDocument();
  expect(dialog.getByRole("img", { name: /^画像/ }).elements()).toHaveLength(1);
  await expect.element(dialog.getByText("2 / 2")).toBeInTheDocument();
  await userEvent.click(previous);
  await expect.element(dialog.getByRole("img", { name: "画像1" })).toBeInTheDocument();
  expect(loadImage).not.toHaveBeenCalled();
});

// 背景の黒の濃さ(0〜1)
function backgroundAlpha(): number {
  const match = /rgba?\([^)]*?([\d.]+)\)$/.exec(getComputedStyle(dialog.element()).backgroundColor);
  return match ? Number(match[1]) : 1;
}

describe.each([
  ["light", 0.7],
  ["dark", 0.4],
])("%s のテーマ", (theme, alpha) => {
  it(`後ろのページを透かし(黒の濃さ ${alpha})、ぼかし、何枚目かの文字は読める(比4.5以上)`, async () => {
    document.documentElement.dataset.theme = theme;
    await show(1);
    await expect.element(dialog).toBeVisible();
    expect(backgroundAlpha()).toBeCloseTo(alpha);
    expect(getComputedStyle(dialog.element()).backdropFilter).toMatch(/blur/);
    expect(
      await contrastWithBackground(dialog.getByText("2 / 3").element()),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("ボタンを Tab で選んだときの線は、何枚目かの文字と同じ白(暗い背景に溶けないように)", async () => {
    document.documentElement.dataset.theme = theme;
    await show(1);
    // 「閉じる」から Shift+Tab で始めのボタンに移り、あとは Tab で順に移る(Tab で選んだときだけの見た目にするため)
    (closeButton.element() as HTMLElement).focus();
    await userEvent.tab({ shift: true });
    for (const button of [downloadButton, closeButton, previous, next]) {
      if (button !== downloadButton) await userEvent.tab();
      const element = button.element();
      expect(document.activeElement).toBe(element);
      const style = getComputedStyle(element);
      expect(style.outlineStyle).toBe("solid");
      expect(style.outlineColor).toBe(getComputedStyle(dialog.getByText("2 / 3").element()).color);
    }
  });
});

it("テーマが「自動」で端末が暗いときも、暗いテーマと同じく薄くする", async () => {
  await emulateMedia([{ name: "prefers-color-scheme", value: "dark" }]);
  await show(1);
  await expect.element(dialog).toBeVisible();
  expect(backgroundAlpha()).toBeCloseTo(0.4);
});

it("前へ・次へは、画面の縦の真ん中の、左右の端に出す(画面の外に出ない)", async () => {
  await show(1);
  await expect.element(previous).toBeVisible();
  for (const [button, side] of [
    [previous, "left"],
    [next, "right"],
  ] as const) {
    const box = button.element().getBoundingClientRect();
    expect(Math.abs((box.top + box.bottom) / 2 - window.innerHeight / 2)).toBeLessThan(1);
    if (side === "left") expect(box.left).toBeLessThan(16);
    else expect(window.innerWidth - box.right).toBeLessThan(16);
  }
});

// 端末ごとの大きさは IconButton のテストで確かめている。ここは、4つとも大きく見る画面の形で出しているか
it("ボタンは、どれも同じ大きさの、地の色のある丸にする(暗い背景の上でも見えるように)", async () => {
  await show(1);
  await expect.element(downloadButton).toBeEnabled();
  // 押せるようになったときの、色が変わる動きを待つ
  await animationsDone(dialog.element());
  const looks = [downloadButton, closeButton, previous, next].map((button) => {
    const { width, height } = button.element().getBoundingClientRect();
    const { backgroundColor, borderRadius } = getComputedStyle(button.element());
    return { width, height, backgroundColor, round: parseFloat(borderRadius) >= width / 2 };
  });
  expect(looks[0].round).toBe(true);
  expect(looks[0].backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
  for (const look of looks) expect(look).toEqual(looks[0]);
});

it.each([
  ["マウスが主の端末(PC)", async () => {}],
  ["指で触る端末(スマホ)", emulateTouchScreen],
])("%sで、画像を出す所は、どのボタンにも重ならない", async (_, device) => {
  await device();
  await show(1);
  await expect.element(drawn(2)).toBeInTheDocument();
  const picture = drawn(2).element().getBoundingClientRect();
  for (const button of [previous, next, downloadButton, closeButton]) {
    expect(overlaps(picture, button.element().getBoundingClientRect())).toBe(false);
  }
});

it("指で触る端末(スマホ)では、何枚目かの文字と右上のボタンの、縦の真ん中を揃える", async () => {
  await emulateTouchScreen();
  await show(1);
  const middle = (element: Element) => {
    const { top, bottom } = element.getBoundingClientRect();
    return (top + bottom) / 2;
  };
  const counter = middle(dialog.getByText("2 / 3").element());
  expect(Math.abs(counter - middle(closeButton.element()))).toBeLessThan(1);
});

it("文字を2倍にした幅 320px のスマホでも、10枚目の「10 / 10」は、ダウンロードのボタンに隠れない", async () => {
  await emulateTouchScreen();
  await setBrowserTextSize(32);
  await setViewport({ width: 320, height: 568 });
  await show(
    MAX_IMAGES - 1,
    Array.from({ length: MAX_IMAGES }, (_, i) => item(`${i}`)),
  );
  const counter = dialog.getByText(`${MAX_IMAGES} / ${MAX_IMAGES}`).element();
  const button = downloadButton.element().getBoundingClientRect();
  expect(overlaps(counter.getBoundingClientRect(), button)).toBe(false);
});

it("閉じる・前へ・次へは、マウスを重ねた・キーボードで選んだときにも名前を出す(記号だけでは何をするか分かりにくいため)", async () => {
  await show(1);
  expect(await tooltipText(closeButton)).toBe("閉じる");
  expect(await tooltipText(previous)).toBe("前の画像");
  expect(await tooltipText(next)).toBe("次の画像");
});

it("前へ・次へで移る。端では押せない", async () => {
  await show(0);
  await expect.element(previous).toHaveAttribute("aria-disabled", "true");
  await userEvent.click(next);
  await expect.element(dialog.getByRole("img", { name: "画像2" })).toBeInTheDocument();
  await userEvent.click(next);
  await expect.element(dialog.getByText("3 / 3")).toBeInTheDocument();
  await expect.element(next).toHaveAttribute("aria-disabled", "true");
  await userEvent.click(previous);
  await expect.element(dialog.getByText("2 / 3")).toBeInTheDocument();
});

it("端まで進めても、押したボタンを選んだまま(選択が落ちない)。その後も矢印キーで移れる", async () => {
  await show(1);
  (next.element() as HTMLButtonElement).focus();
  await userEvent.keyboard("{Enter}");
  await expect.element(dialog.getByText("3 / 3")).toBeInTheDocument();
  await expect.element(next).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  await expect.element(dialog.getByText("3 / 3")).toBeInTheDocument();
  await expect.element(next).toHaveFocus();
  await userEvent.keyboard("{ArrowLeft}");
  await expect.element(dialog.getByText("2 / 3")).toBeInTheDocument();
});

it("端のボタンをマウスで押しても、移らず、閉じない(後ろの、押すと閉じる所に届かない)", async () => {
  await show(0);
  await expect.element(dialog.getByRole("img", { name: "画像1" })).toBeInTheDocument();
  const box = previous.element().getBoundingClientRect();
  await userEvent.click(page.elementLocator(document.body), {
    position: { x: box.left + box.width / 2, y: box.top + box.height / 2 },
  });
  await quietPeriod();
  expect(onclose).not.toHaveBeenCalled();
  await expect.element(dialog).toBeVisible();
  await expect.element(dialog.getByText("1 / 3")).toBeInTheDocument();
});

it("端のボタンは、押せないと読み上げで伝え、マウスを乗せても指の形にしない。端でなければ押せる", async () => {
  await show(0);
  await expect.element(previous).toHaveAttribute("aria-disabled", "true");
  expect(getComputedStyle(previous.element()).cursor).toBe("default");
  await expect.element(next).toHaveAttribute("aria-disabled", "false");
  expect(getComputedStyle(next.element()).cursor).toBe("pointer");
});

describe("前後の画像", () => {
  it("今の画像の左右に、前後の画像を並べて置き、先に読み込む。読み上げるのは今の画像だけ", async () => {
    await show(1);
    await expect.element(drawn(1)).toBeInTheDocument();
    await expect.element(drawn(3)).toBeInTheDocument();
    expect(loadImage).toHaveBeenCalledWith("m", "a", "large");
    expect(loadImage).toHaveBeenCalledWith("m", "c", "large");
    const width = imageArea().clientWidth;
    expect(leftOf(1)()).toBe(leftOf(2)() - width);
    expect(leftOf(3)()).toBe(leftOf(2)() + width);
    expect(dialog.getByRole("img", { name: /^画像/ }).elements()).toHaveLength(1);
    // 前後の画像は、画面の外に置く(横にスクロールできるようにしない)
    expect(dialog.element().scrollWidth).toBe(dialog.element().clientWidth);
  });

  it("前後の1枚ずつだけを置く(端では、その先には置かない)", async () => {
    await show(0, [item("a"), item("b"), item("c"), item("d")]);
    await expect.element(drawn(2)).toBeInTheDocument();
    expect(dialog.element().querySelectorAll("img")).toHaveLength(2);
    expect(loadImage).not.toHaveBeenCalledWith("m", "c", expect.anything());
  });

  it("ボタン・矢印キーで移るときも、移る先の画像が横から動いて来て止まる", async () => {
    await show(1);
    await expect.element(drawn(3)).toBeInTheDocument();
    const rest = leftOf(2)();
    for (const [press, arrived] of [
      [() => userEvent.click(next), 3],
      [() => userEvent.keyboard("{ArrowLeft}"), 2],
    ] as const) {
      await holdAnimations();
      await press();
      expect(strip().getAnimations()).not.toHaveLength(0);
      expect(leftOf(arrived)()).not.toBe(rest);
      await resumeAnimations();
      await expect.poll(leftOf(arrived)).toBe(rest);
    }
  });

  it.each([
    ["次へ", 0, next, [1, 2, 3]],
    ["前へ", 2, previous, [3, 2, 1]],
  ] as const)(
    "%s動いて移る途中は、移る前の画像も置いておき、止まったら、前後の1枚ずつに戻す",
    async (_, start, button, [from, middle, to]) => {
      await show(start);
      await expect.element(drawn(middle)).toBeInTheDocument();
      // 動き終える前に、もう1枚移る
      await holdAnimations();
      await userEvent.click(button);
      await userEvent.click(button);
      await expect.element(dialog.getByRole("img", { name: `画像${to}` })).toBeInTheDocument();
      await expect.element(drawn(from)).toBeInTheDocument();
      await resumeAnimations();
      await animationsDone(strip());
      await expect.element(drawn(from)).not.toBeInTheDocument();
      await expect.element(drawn(middle)).toBeInTheDocument();
    },
  );

  it("動きを減らす設定の端末では、動かさずにすぐ替え、前後の1枚ずつに戻す", async () => {
    await emulateMedia([{ name: "prefers-reduced-motion", value: "reduce" }]);
    await show(1);
    await expect.element(drawn(3)).toBeInTheDocument();
    const rest = leftOf(2)();
    await userEvent.click(next);
    expect(strip().getAnimations()).toHaveLength(0);
    await expect.poll(leftOf(3)).toBe(rest);
    await expect.element(drawn(1)).not.toBeInTheDocument();
  });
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

it.each(["ArrowLeft", "ArrowRight"])("変換(IME)のための %s では、移らない", async (key) => {
  await show(1);
  await expect.element(dialog.getByText("2 / 3")).toBeInTheDocument();
  dialog
    .element()
    .dispatchEvent(new KeyboardEvent("keydown", { key, keyCode: 229, bubbles: true }));
  await quietPeriod();
  expect(dialog.getByText("2 / 3").query()).not.toBeNull();
});

// 払う決まり(どれだけ払えば移る・閉じるか等)は、swipe のテストで確かめている。ここでは、払う所と移る先・閉じることのつなぎと、画像の帯の動き
describe("払う", () => {
  // 払う所。画像が出てから探す
  async function swipeArea(): Promise<HTMLElement> {
    await expect.element(dialog.getByRole("img")).toBeInTheDocument();
    return imageArea();
  }

  // 画像(並べた帯)が、払い始める前の位置から横にどれだけ動いて見えるか(px。左へ動くと負)
  function offsetFromStart(): () => number {
    const start = strip().getBoundingClientRect().left;
    return () => Math.round(strip().getBoundingClientRect().left - start);
  }

  // 1本の指の知らせを送る(押すのは払う所に、動かす・離すのは画面全体に)
  function send(target: EventTarget, type: string, x: number, y = 0) {
    target.dispatchEvent(
      new PointerEvent(type, {
        pointerId: 1,
        isPrimary: true,
        button: 0,
        clientX: x,
        clientY: y,
        bubbles: true,
      }),
    );
  }

  // 50px 動かした後に待つ(速く払ったとみなされて移らないよう、50px を 0.5px/ms より遅く動かす)
  const slowly = () => new Promise((resolve) => setTimeout(resolve, 150));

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

  // 端で動かす量(割合)は swipe のテストで確かめている。ここは、端かどうかを払う処理に渡しているか
  it("最後の画像で左へ払うと、端なので指の動きより小さくしか動かさない", async () => {
    await show(2);
    const area = await swipeArea();
    const moved = offsetFromStart();
    send(area, "pointerdown", 300);
    // 指は90px動かす
    send(window, "pointermove", 210);
    await expect.poll(moved).toBeLessThan(0);
    expect(moved()).toBeGreaterThan(-90);
    send(window, "pointerup", 210);
  });

  it("払っている間は、前後の画像ごと指に付いて動かし(次の画像が横から見えてくる)、移らなければ、離したら元の位置へ動いて戻る", async () => {
    await normalSpeedAnimations();
    await show(1);
    const area = await swipeArea();
    await expect.element(drawn(3)).toBeInTheDocument();
    const [current, following] = [leftOf(2)(), leftOf(3)()];
    send(area, "pointerdown", 300);
    send(window, "pointermove", 250);
    await expect.poll(leftOf(2)).toBe(current - 50);
    expect(leftOf(3)()).toBe(following - 50);
    // 払っている間は、指に遅れないよう、戻すときの動きを付けない
    expect(strip().getAnimations()).toHaveLength(0);
    await slowly();
    send(window, "pointerup", 250);
    await expect.poll(() => strip().getAnimations().length).toBeGreaterThan(0);
    await expect.poll(leftOf(2)).toBe(current);
  });

  it("払って移るときは、離した所から、移る先の画像が止まる位置まで動く", async () => {
    await show(1);
    const area = await swipeArea();
    await expect.element(drawn(3)).toBeInTheDocument();
    const [rest, following] = [leftOf(2)(), leftOf(3)()];
    send(area, "pointerdown", 300);
    send(window, "pointermove", 100);
    await expect.poll(leftOf(3)).toBe(following - 200);
    await holdAnimations();
    send(window, "pointerup", 100);
    await expect.element(dialog.getByText("3 / 3")).toBeInTheDocument();
    expect(strip().getAnimations()).not.toHaveLength(0);
    expect(leftOf(3)()).toBe(following - 200);
    await resumeAnimations();
    await expect.poll(leftOf(3)).toBe(rest);
  });

  it("動いて移る途中で払い始めたら、その位置から指に付いて動かす(止まる位置へ跳ばない)", async () => {
    await show(0);
    const area = await swipeArea();
    const rest = leftOf(1)();
    // 動きを途中で止めて、その位置で払い始める
    await holdAnimations();
    await userEvent.click(next);
    strip().getAnimations()[0].currentTime = 10;
    const caught = leftOf(2)();
    expect(caught).toBeGreaterThan(rest);
    expect(caught).toBeLessThan(rest + area.clientWidth);
    send(area, "pointerdown", 300);
    send(window, "pointermove", 300 - SLOP_PX);
    await expect.poll(() => strip().getAnimations()).toHaveLength(0);
    expect(leftOf(2)()).toBe(caught - SLOP_PX);
    send(window, "pointerup", 300 - SLOP_PX);
  });

  it("動きを減らす設定の端末では、離したら動かさずに、すぐ元の位置に戻す", async () => {
    await emulateMedia([{ name: "prefers-reduced-motion", value: "reduce" }]);
    await show(1);
    const area = await swipeArea();
    const moved = offsetFromStart();
    send(area, "pointerdown", 300);
    send(window, "pointermove", 250);
    await expect.poll(moved).toBe(-50);
    await slowly();
    send(window, "pointerup", 250);
    await expect.poll(moved).toBe(0);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(strip().getAnimations()).toHaveLength(0);
  });

  describe("下に", () => {
    // 今の画像の、画面の上からの位置(px)
    const top = () => Math.round(drawn(1).element().getBoundingClientRect().top);
    const opacity = () => Number(getComputedStyle(dialog.element()).opacity);
    // 後ろのページのぼかしの強さ(px)
    const blur = () =>
      Number(/blur\(([\d.]+)px\)/.exec(getComputedStyle(dialog.element()).backdropFilter)?.[1]);

    it("払っている間は、画像を指に付いて下へ動かし、動かした分だけ背景の黒とぼかしを弱める(絵とボタンは薄くしない)。早く離したら、動いて元に戻る", async () => {
      await normalSpeedAnimations();
      await show();
      const area = await swipeArea();
      const full = { alpha: backgroundAlpha(), blur: blur() };
      const rest = top();
      send(area, "pointerdown", 300, 100);
      send(window, "pointermove", 300, 150);
      await expect.poll(top).toBe(rest + 50);
      const shade = 1 - 50 / window.innerHeight;
      expect(backgroundAlpha()).toBeCloseTo(full.alpha * shade);
      expect(blur()).toBeCloseTo(full.blur * shade);
      expect(opacity()).toBe(1);
      expect(strip().getAnimations()).toHaveLength(0);
      expect(dialog.element().getAnimations()).toHaveLength(0);
      await slowly();
      send(window, "pointerup", 300, 150);
      await expect.poll(() => strip().getAnimations().length).toBeGreaterThan(0);
      await expect.poll(top).toBe(rest);
      await expect.poll(backgroundAlpha).toBe(full.alpha);
      await expect.poll(blur).toBe(full.blur);
      expect(onclose).not.toHaveBeenCalled();
    });

    it("払って離すと、離した所から下へ出ていきながら消え、終わったら閉じる(選択と履歴の印は、閉じるボタンと同じに戻す)", async () => {
      const opener = focusStandIn();
      await show();
      const area = await swipeArea();
      const rest = top();
      send(area, "pointerdown", 300, 100);
      send(window, "pointermove", 300, 400);
      await expect.poll(top).toBe(rest + 300);
      await holdAnimations();
      send(window, "pointerup", 300, 400);
      await expect.poll(() => strip().getAnimations().length).toBeGreaterThan(0);
      expect(top()).toBe(rest + 300);
      expect(opacity()).toBe(1);
      await quietPeriod();
      expect(onclose).not.toHaveBeenCalled();
      const [slide] = strip().getAnimations();
      slide.currentTime = Number(slide.effect!.getComputedTiming().duration) - 1;
      for (const fade of dialog.element().getAnimations()) fade.currentTime = slide.currentTime;
      expect(top()).toBeGreaterThan(rest + area.clientHeight * 0.9);
      expect(opacity()).toBeLessThan(0.1);
      await resumeAnimations();
      await expectClosed();
      expect(document.activeElement).toBe(opener);
    });

    it("早く離して元に戻る途中で、もう一度下に払い始めたら、その位置から指に付いて動かす(止まる位置へ跳ばない)", async () => {
      await show();
      const area = await swipeArea();
      const rest = top();
      send(area, "pointerdown", 300, 100);
      send(window, "pointermove", 300, 200);
      await expect.poll(top).toBe(rest + 100);
      await holdAnimations();
      // 途中で止められたことにして、必ず戻す
      send(window, "pointercancel", 300, 200);
      await expect.poll(() => strip().getAnimations().length).toBeGreaterThan(0);
      send(area, "pointerdown", 300, 100);
      send(window, "pointermove", 300, 100 + SLOP_PX);
      await expect.poll(() => strip().getAnimations()).toHaveLength(0);
      expect(top()).toBe(rest + 100 + SLOP_PX);
      send(window, "pointercancel", 300, 100 + SLOP_PX);
    });

    it("出ていく途中に横へ払っても、止まらずに閉じる", async () => {
      await show();
      const area = await swipeArea();
      await holdAnimations();
      send(area, "pointerdown", 300, 100);
      send(window, "pointermove", 300, 400);
      send(window, "pointerup", 300, 400);
      await expect.poll(() => strip().getAnimations().length).toBeGreaterThan(0);
      // 指が触れる所にある要素に送る(払う所は、もう指を受けない)
      const touched = document.elementFromPoint(area.clientWidth / 2, 200)!;
      send(touched, "pointerdown", 300, 200);
      send(window, "pointermove", 200, 200);
      await quietPeriod();
      expect(strip().getAnimations()).not.toHaveLength(0);
      send(window, "pointerup", 200, 200);
      await resumeAnimations();
      await expectClosed();
    });

    it("動きを減らす設定の端末では、離したらすぐ閉じる(開いている間に設定を変えたときも)", async () => {
      await show();
      const area = await swipeArea();
      await userEvent.click(next);
      await animationsDone(strip());
      await emulateMedia([{ name: "prefers-reduced-motion", value: "reduce" }]);
      await holdAnimations();
      send(area, "pointerdown", 300, 100);
      send(window, "pointermove", 300, 400);
      send(window, "pointerup", 300, 400);
      await expectClosed();
    });

    it("付ける前の画像(書く欄)1枚だけでも、払って閉じられる", async () => {
      await show(0, [{ blob: webp() }]);
      const area = await swipeArea();
      send(area, "pointerdown", 300, 100);
      send(window, "pointermove", 300, 400);
      send(window, "pointerup", 300, 400);
      await expectClosed();
    });

    it("本物の指の動き(タッチ)でも、ブラウザのスクロールに取られずに、払って閉じられる", async () => {
      await emulateTouchScreen();
      // 後ろのページを、縦にスクロールできる長さにする
      const tall = document.body.appendChild(document.createElement("div"));
      tall.style.height = "3000px";
      onTestFinished(() => tall.remove());
      await show();
      await swipeArea();
      await swipeDownByTouch();
      await expectClosed();
      expect(window.scrollY).toBe(0);
    });
  });
});

it("1枚だけなら、前へ・次へを出さない(何枚目かは出し、開いたら読み上げる)", async () => {
  await show(0, [item("a")]);
  await expect.element(dialog.getByText("1 / 1")).toBeInTheDocument();
  await expect.element(dialog).toHaveAccessibleDescription("1枚目（全1枚）");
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
  const input = focusedOutsideInput("input");
  await show();
  await expect.element(closeButton).toHaveFocus();
  await userEvent.click(closeButton);
  await expect.poll(() => onclose).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(input);
});

describe("開いたボタンが、開いている間に消えたとき(ほかの端末・タブで、画像を外した・メモを消した)", () => {
  // 画面の中身に、書く欄と、開くボタンのあるカードを並べ(行は、一覧と同じく、プログラムからだけ選べる。IncrementalList.svelte)、
  // 1枚目のカードの中(from)を選んで開く。返すのは、各カードの行
  async function openFromCard(count: number, from: "button" | "textarea" = "button") {
    const main = document.body.appendChild(document.createElement("main"));
    onTestFinished(() => main.remove());
    main.innerHTML =
      "<form><textarea></textarea></form><ul>" +
      '<li tabindex="-1"><article data-memo-id="m"><textarea></textarea><button>開く</button></article></li>'.repeat(
        count,
      ) +
      "</ul>";
    main.querySelector<HTMLElement>(`article ${from}`)!.focus();
    await show();
    await expect.element(closeButton).toHaveFocus();
    return [...main.querySelectorAll("li")];
  }

  it("閉じたら、本文ではなく、そのカードの「画像を添付」を選ぶ(次に押したキーが、本文に入らないように)", async () => {
    const [row] = await openFromCard(2);
    const picker = document.createElement("button");
    picker.dataset.imagePick = "";
    row.querySelector("button")!.replaceWith(picker);
    await userEvent.click(closeButton);
    await expect.poll(() => document.activeElement).toBe(picker);
  });

  it("開いたときに、どこも選んでいなかったら、閉じても何も選ばない", async () => {
    // 閉じた後に、選択がページの頭にあることを確かめるため
    allowFocusLoss();
    const main = document.body.appendChild(document.createElement("main"));
    onTestFinished(() => main.remove());
    main.innerHTML = '<h1 tabindex="-1">見出し</h1><article><textarea></textarea></article>';
    (document.activeElement as HTMLElement | null)?.blur();
    await show();
    await expect.element(closeButton).toHaveFocus();
    await userEvent.click(closeButton);
    await expect.poll(() => onclose).toHaveBeenCalledOnce();
    expect(main.contains(document.activeElement)).toBe(false);
  });

  it.each([
    ["ボタン", "button"],
    ["本文", "textarea"],
  ] as const)(
    "カードも消えていたら、%sから開いていても、隣のカードの、本文ではなく行を選ぶ(次に押したキーが、隣のメモに入らないように)",
    async (_, from) => {
      const [first, second] = await openFromCard(2, from);
      first.remove();
      await userEvent.click(closeButton);
      await expect.poll(() => document.activeElement).toBe(second);
    },
  );

  it("隣のカードも消えていたら、その次に残るカードの行を選ぶ", async () => {
    const [first, second, third] = await openFromCard(3);
    first.remove();
    second.remove();
    await userEvent.click(closeButton);
    await expect.poll(() => document.activeElement).toBe(third);
  });

  it("カードも消え、隣のカードもなければ、書く欄ではなく、空の文言を選ぶ", async () => {
    const [row] = await openFromCard(1);
    const empty = document.createElement("p");
    empty.tabIndex = -1;
    empty.dataset.emptyMessage = "";
    row.parentElement!.replaceWith(empty);
    await userEvent.click(closeButton);
    await expect.poll(() => document.activeElement).toBe(empty);
  });
});

describe("絵の外を押す", () => {
  // 出している画像の要素(枠いっぱい。正方形の絵を、縦長の画面で真ん中に描くため、上下に余白がある)
  const picture = dialog.getByRole("img", { name: "画像1" });

  // 読み終えた絵が出るまで待つ(絵の大きさが分かってから押す)
  async function shown() {
    await show();
    await expect
      .poll(() => (picture.element() as HTMLImageElement).naturalWidth)
      .toBeGreaterThan(0);
  }

  it("絵の上下の余白を押すと、閉じる", async () => {
    await shown();
    await userEvent.click(picture, { position: { x: 20, y: 5 } });
    await expectClosed();
  });

  it("画像の周りの余白(画像の要素の外)を押しても、閉じる", async () => {
    await shown();
    const area = imageArea();
    await userEvent.click(page.elementLocator(area), { position: { x: 5, y: 5 } });
    await expectClosed();
  });

  it("絵の上を押しても、閉じない(見ている途中で、うっかり閉じないように)", async () => {
    await shown();
    await userEvent.click(picture);
    await quietPeriod();
    expect(onclose).not.toHaveBeenCalled();
    await expect.element(dialog).toBeVisible();
  });

  it("払ってから、始めの所へ戻して離したときも、閉じない(払うのをやめただけのため)", async () => {
    await shown();
    const area = imageArea();
    const box = area.getBoundingClientRect();
    const at = (x: number) => ({ clientX: x, clientY: box.top + 5, bubbles: true });
    const finger = { isPrimary: true, button: 0, pointerId: 1 };
    area.dispatchEvent(new PointerEvent("pointerdown", { ...at(100), ...finger }));
    area.dispatchEvent(new PointerEvent("pointermove", { ...at(200), ...finger }));
    area.dispatchEvent(new PointerEvent("pointermove", { ...at(100), ...finger }));
    area.dispatchEvent(new PointerEvent("pointerup", { ...at(100), ...finger }));
    area.dispatchEvent(new MouseEvent("click", at(100)));
    await quietPeriod();
    expect(onclose).not.toHaveBeenCalled();
  });

  // 本物のマウスの知らせを、ボタンのない左下の余白から up(px)だけ上に送る
  function mouse(type: "mousePressed" | "mouseMoved" | "mouseReleased", up: number) {
    const { left, bottom } = imageArea().getBoundingClientRect();
    const at = inWindow({ x: left + 5, y: bottom - 5 - up });
    return chromium().send("Input.dispatchMouseEvent", {
      type,
      button: "left",
      buttons: 1,
      clickCount: 1,
      ...at,
    });
  }

  it("上へ動かしてから、始めの所へ戻して離したときも、閉じない(払いとみなさない動きでも、押しただけではないため)", async () => {
    await shown();
    await mouse("mousePressed", 0);
    await mouse("mouseMoved", SLOP_PX);
    await mouse("mouseMoved", 0);
    await mouse("mouseReleased", 0);
    await quietPeriod();
    expect(onclose).not.toHaveBeenCalled();
  });

  it("押している間に少しずれただけなら、閉じる(手が小さく動いても、押したとみなす)", async () => {
    await shown();
    await mouse("mousePressed", 0);
    await mouse("mouseMoved", SLOP_PX - 1);
    await mouse("mouseReleased", SLOP_PX - 1);
    await expectClosed();
  });

  it("押してから動かして離したときは、閉じない(払った後の指で閉じないように)", async () => {
    await shown();
    const area = imageArea();
    const box = area.getBoundingClientRect();
    const at = (x: number) => ({ clientX: x, clientY: box.top + 5, bubbles: true });
    area.dispatchEvent(new PointerEvent("pointerdown", { ...at(100), isPrimary: true, button: 0 }));
    area.dispatchEvent(new MouseEvent("click", at(100 + SLOP_PX)));
    await quietPeriod();
    expect(onclose).not.toHaveBeenCalled();
  });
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
  history.back();
  await expectClosed();
  expect(back).toHaveBeenCalledOnce();
});

it("閉じずに消えたら、足した履歴の印を戻す(閉じるようには知らせない)", async () => {
  await show();
  expect(history.state).not.toEqual(mark.state);
  result!.unmount();
  await mark.settled();
  expect(onclose).not.toHaveBeenCalled();
});

describe("ダウンロード", () => {
  it("添付した画像では、閉じるの左に出し、押すと今出している画像を保存する(移ったら、移った先の画像)", async () => {
    const blobs: Record<string, Blob> = { a: webp(), b: webp() };
    vi.mocked(loadImage).mockImplementation(async (memoId, id) =>
      // 付いているメモも、保存のボタンに渡しているか
      memoId === "m" ? blobs[id] : undefined,
    );
    await show(0);
    await expect.element(downloadButton).toBeEnabled();
    const download = downloadButton.element().getBoundingClientRect();
    const close = closeButton.element().getBoundingClientRect();
    expect(download.right).toBeLessThan(close.left);
    expect(Math.abs(download.top - close.top)).toBeLessThan(1);
    await downloadButton.click();
    expect(vi.mocked(saveImage).mock.lastCall![0]).toBe(blobs.a);

    await next.click();
    await expect.element(dialog.getByText("2 / 3")).toBeInTheDocument();
    await expect.element(downloadButton).toBeEnabled();
    await downloadButton.click();
    expect(vi.mocked(saveImage).mock.lastCall![0]).toBe(blobs.b);
  });

  it("付ける前の画像(書く欄)では出さない(元のファイルが手元にあるため)", async () => {
    await show(0, [{ blob: webp() }]);
    await expect.element(closeButton).toBeVisible();
    await expect.element(downloadButton).not.toBeInTheDocument();
  });
});
