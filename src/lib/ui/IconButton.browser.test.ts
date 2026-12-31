import XIcon from "@lucide/svelte/icons/x";
import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { tooltipText } from "../../test/tooltip";
import { emulateMedia } from "../../test/chromium";
import { contrastOver, cssColor, isErrorColor } from "../../test/color";
import { drawingOf } from "../../test/drawing";
import { placement, spinner } from "../../test/placement";
import { pressArea } from "../../test/press-area";
import { emulateTouchScreen, touchSize } from "../../test/touch";
import { isUpsideDown } from "../../test/upside-down";
import { animationsDone } from "../../test/wait";
import IconButton from "./IconButton.svelte";

const button = page.getByRole("button", { name: "削除" });

type Props = Partial<Parameters<typeof IconButton>[1]>;

function show(props: Props = {}) {
  return render(IconButton, { label: "削除", size: "sm", icon: XIcon, ...props });
}

it("文字は出さずにアイコンで出し、読み上げと吹き出しで名前を伝える(絵だけでは何をするか分かりにくいため)", async () => {
  await show();
  await expect.element(button).toHaveTextContent("");
  expect(await tooltipText(button)).toBe("削除");
  // 読み上げの名前は aria-label で付ける(title だけで付く名前は、読み上げによっては読まれないため)
  await expect.element(button).toHaveAttribute("aria-label", "削除");
  await expect.element(button).toHaveAttribute("type", "button");
  expect(button.element().querySelector("svg")?.innerHTML).toBe(drawingOf(XIcon));
});

it("吹き出しの名前を分けて渡したら、読み上げの名前はそのまま、吹き出しにだけそれを出す", async () => {
  await show({ label: "「買い物」を削除", title: "削除" });
  const named = page.getByRole("button", { name: "「買い物」を削除" });
  await expect.element(named).toHaveAttribute("aria-label", "「買い物」を削除");
  expect(await tooltipText(named)).toBe("削除");
});

// 大きさごとの寸法は Icon のテストで確かめている。ここは、渡した大きさを Icon に渡しているか
it("アイコンは、渡した大きさとクラスで出す", async () => {
  const width = async (size: "sm" | "md") => {
    const { unmount } = await show({ size, iconClass: "rotate-180" });
    const svg = button.element().querySelector("svg")!;
    expect(isUpsideDown(svg)).toBe(true);
    const { width } = svg.getBoundingClientRect();
    unmount();
    return width;
  };
  expect(await width("md")).toBeGreaterThan(await width("sm"));
});

it("ボタンには、渡したクラスを付け、決まった形(枠も地の色もない正方形)はそのまま", async () => {
  await show({ class: "text-error" });
  expect(await isErrorColor(button.element())).toBe(true);
  const box = button.element().getBoundingClientRect();
  expect(box.width).toBeGreaterThan(0);
  expect(box.width).toBe(box.height);
  // 枠も地の色もない(上の列・カードの文字に並べても目立たないように)
  const style = getComputedStyle(button.element());
  expect(style.backgroundColor).toBe("rgba(0, 0, 0, 0)");
  expect(style.borderTopColor).toBe("rgba(0, 0, 0, 0)");
});

// 地の色のある、丸いボタンか
function expectFilledCircle() {
  const style = getComputedStyle(button.element());
  const { width } = button.element().getBoundingClientRect();
  expect(parseFloat(style.borderRadius)).toBeGreaterThanOrEqual(width / 2);
  expect(style.backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
}

// 押せる所が、アイコンを真ん中にした size 四方か。四隅の近くも押せるか(ボタンの角は丸いため、3px 内側で見る)
function expectPressedAroundIcon(size: number) {
  const area = pressArea(button.element());
  expect([area.width, area.height]).toEqual([size, size]);
  const icon = button.element().querySelector("svg")!.getBoundingClientRect();
  expect(area.left + area.right).toBe(icon.left + icon.right);
  expect(area.top + area.bottom).toBe(icon.top + icon.bottom);
  for (const x of [area.left + 3, area.right - 3])
    for (const y of [area.top + 3, area.bottom - 3])
      expect(document.elementFromPoint(x, y)).toBe(button.element());
}

describe("押せる所の大きさ", () => {
  // ボタンを出し、見た目の大きさを返す
  const drawn = async (size: "sm" | "md") => {
    const { container } = await show({ size });
    // 周りも測れるよう、画面の端から離す
    container.style.margin = "40px";
    const { width, height } = button.element().getBoundingClientRect();
    return [width, height];
  };

  it.each(["sm", "md"] as const)(
    "指で触る端末(スマホ)では、%s を、指で押す大きさの正方形にする",
    async (size) => {
      await emulateTouchScreen();
      expect(await drawn(size)).toEqual([touchSize(), touchSize()]);
      expectPressedAroundIcon(touchSize());
    },
  );

  it.each(["sm", "md"] as const)(
    "マウスが主の端末(PC)では、%s は 32px 四方のまま(並びを詰めておく)",
    async (size) => {
      expect(await drawn(size)).toEqual([32, 32]);
      expectPressedAroundIcon(32);
    },
  );
});

it.each([
  ["マウスが主の端末(PC)", false],
  ["指で触る端末(スマホ。大きくすると、押すと拡大する所がなくなるため)", true],
])(
  "thumbnail の形では、%sで、24px の丸にし、押せる所は、アイコンを真ん中にした 32px 四方にする",
  async (_, touch) => {
    if (touch) await emulateTouchScreen();
    // サムネイル(64px 四方)の代わりの枠に置く。周りを測れるよう、画面の端から離す
    const { container } = await show({ variant: "thumbnail", style: "position: absolute" });
    container.style.cssText = "position: relative; margin: 40px; width: 64px; height: 64px";
    const shown = button.element().getBoundingClientRect();
    // 見た目は、サムネイルの真ん中(押すと拡大する所)を覆わない小さな丸
    expect([shown.width, shown.height]).toEqual([24, 24]);
    // 画像の上でも見えるよう、地の色がある
    expectFilledCircle();
    expectPressedAroundIcon(32);
  },
);

// ボタンの周りに、ぼかさずに広げた影(線の下に敷く面)。なければ undefined。
// 影の書き方は「色 x y ぼかし 広がり」。daisyUI のボタンの影と、何も描かない影も並ぶため、広がりのあるもの(内側の影 inset は除く)を選ぶ
function underlay(): { color: string; spread: number } | undefined {
  const { boxShadow } = getComputedStyle(button.element());
  const found = boxShadow.match(/(\S+\([^)]*\)) 0px 0px 0px ([1-9]\d*)px(?! inset)/);
  return found ? { color: found[1], spread: Number(found[2]) } : undefined;
}

// 写真の上に出る線は、写真の色によっては見えないため、線の内と外に、線と見分けられる色を敷いてある
it.each([
  ["light", "押せるとき", {}],
  ["dark", "押せるとき", {}],
  ["light", "待っている間", { busy: true, inactive: true }],
  ["dark", "待っている間", { busy: true, inactive: true }],
])(
  "thumbnail の形では、キーボードで選んだときの線の両側に、線との比が3以上の面を敷く(%s のテーマ、%s)",
  async (theme, _, props) => {
    document.documentElement.dataset.theme = theme;
    await show({ variant: "thumbnail", ...props });
    await userEvent.tab();
    await expect.element(button).toHaveFocus();
    await animationsDone(button.element());
    const { outlineColor, outlineOffset, outlineStyle, outlineWidth } = getComputedStyle(
      button.element(),
    );
    expect(outlineStyle).toBe("solid");
    expect(parseFloat(outlineOffset)).toBeGreaterThan(0);
    const { color, spread } = underlay()!;
    expect(contrastOver(outlineColor, [color])).toBeGreaterThanOrEqual(3);
    expect(spread).toBeGreaterThan(parseFloat(outlineOffset) + parseFloat(outlineWidth));
  },
);

it.each([
  ["押せるとき", {}],
  ["待っている間", { busy: true, inactive: true }],
])(
  "thumbnail の形では、ハイコントラストの表示でも、キーボードで選んだときの線は、丸の地の色の上に出て見分けられる(影は消えるため。%s)",
  async (_, props) => {
    await emulateMedia([{ name: "forced-colors", value: "active" }]);
    await show({ variant: "thumbnail", ...props });
    await userEvent.tab();
    await expect.element(button).toHaveFocus();
    await animationsDone(button.element());
    const { outlineColor, outlineOffset, outlineStyle, outlineWidth, backgroundColor } =
      getComputedStyle(button.element());
    expect(outlineStyle).toBe("solid");
    // 線の外の端が、丸からはみ出さない
    expect(parseFloat(outlineOffset) + parseFloat(outlineWidth)).toBeLessThanOrEqual(0);
    // 下の写真が、線に似た色でも見える(地の色が透けない)
    expect(contrastOver(outlineColor, [outlineColor, backgroundColor])).toBeGreaterThanOrEqual(3);
  },
);

// 写真の色は分からないため、印に一番似た色(明るいテーマでは黒、暗いテーマでは白)の写真で測る
it.each([
  ["light", "black"],
  ["dark", "white"],
])(
  "thumbnail の形では、待っている間の印は、写真の色によらず見える(比が3以上。%s のテーマで、%s の写真)",
  async (theme, photo) => {
    document.documentElement.dataset.theme = theme;
    await show({ variant: "thumbnail", busy: true, inactive: true });
    await animationsDone(button.element());
    const { backgroundColor } = getComputedStyle(button.element());
    const { color } = getComputedStyle(spinner(button.element())!);
    expect(contrastOver(color, [photo, backgroundColor])).toBeGreaterThanOrEqual(3);
  },
);

it("thumbnail の形では、マウスで押しただけのときは、線の面を敷かない", async () => {
  await show({ variant: "thumbnail" });
  await userEvent.click(button);
  await expect.element(button).toHaveFocus();
  await animationsDone(button.element());
  expect(underlay()).toBeUndefined();
});

describe("viewer の形(大きく見る画面の暗い背景の上でも見えるよう、地の色のある丸)", () => {
  const drawn = async () => {
    const { container } = await show({ variant: "viewer", size: "md" });
    // 周りも測れるよう、画面の端から離す
    container.style.margin = "40px";
    const { width, height } = button.element().getBoundingClientRect();
    return [width, height];
  };

  it("指で触る端末(スマホ)では、指で押す大きさにする", async () => {
    await emulateTouchScreen();
    expect(await drawn()).toEqual([touchSize(), touchSize()]);
    expectFilledCircle();
  });

  it("マウスが主の端末(PC)では、40px のまま", async () => {
    expect(await drawn()).toEqual([40, 40]);
    expectFilledCircle();
  });

  // 大きく見る画面の背景(ImageViewer.svelte)。テーマごとの、ページの色と、その上に重ねる黒(濃さは ImageViewer のテストでも確かめている)
  const SHADES = { light: "rgb(0 0 0 / 70%)", dark: "rgb(0 0 0 / 40%)" };
  // 背景との比(丸)と、丸との比(アイコン・待っている印)を測る
  const contrasts = (theme: keyof typeof SHADES, mark: string) => {
    const backdrop = [cssColor("var(--color-base-100)"), SHADES[theme]];
    const { backgroundColor } = getComputedStyle(button.element());
    return {
      disc: contrastOver(backgroundColor, backdrop),
      mark: contrastOver(mark, [...backdrop, backgroundColor]),
    };
  };
  const iconColor = () => getComputedStyle(button.element()).color;

  it.each(["light", "dark"] as const)(
    "押せない(inactive)ときは、丸もアイコンも、はっきり分かるほど押せるときより背景に近い色にするが、アイコンは丸に紛れさせない(%s のテーマ)",
    async (theme) => {
      document.documentElement.dataset.theme = theme;
      const { rerender } = await show({ variant: "viewer", size: "md" });
      await animationsDone(button.element());
      const usable = contrasts(theme, iconColor());
      await rerender({ inactive: true });
      await animationsDone(button.element());
      const inactive = contrasts(theme, iconColor());
      expect(inactive.mark).toBeLessThan(usable.mark / 2);
      // 暗いテーマの丸は、押せるときも背景とほとんど同じ色(比1.1)のため、差を大きくはできない
      expect(inactive.disc).toBeLessThan(theme === "light" ? usable.disc / 2 : usable.disc);
      // 測った値は2.6(明るいテーマ)と5.0(暗いテーマ)。daisyUI の押せない見た目では1.2と1.9で、ほとんど見えない
      expect(inactive.mark).toBeGreaterThan(2);
    },
  );

  it("ハイコントラストの表示では、押せないときのアイコンを、押せるときと違う色(押せない印の色)にする", async () => {
    await emulateMedia([{ name: "forced-colors", value: "active" }]);
    const { rerender } = await show({ variant: "viewer", size: "md" });
    const usable = iconColor();
    await rerender({ inactive: true });
    await animationsDone(button.element());
    expect(iconColor()).toBe(cssColor("GrayText"));
    expect(iconColor()).not.toBe(usable);
  });

  // 暗いテーマの丸は、どの濃さでも白い印より十分に暗いため、明るいテーマだけを見る
  it("待っている(busy)間は、白い印が丸に紛れない(明るいテーマ)", async () => {
    document.documentElement.dataset.theme = "light";
    await show({ variant: "viewer", size: "md", busy: true, inactive: true });
    await animationsDone(button.element());
    expect(contrasts("light", "white").mark).toBeGreaterThanOrEqual(3);
  });
});

it("ghost の形では、押せない(inactive)ときも、地の色を付けない", async () => {
  await show({ inactive: true });
  await animationsDone(button.element());
  expect(getComputedStyle(button.element()).backgroundColor).toBe("rgba(0, 0, 0, 0)");
});

it("ほか(押したときの処理・aria-expanded 等)は、そのままボタンに渡す", async () => {
  const onclick = vi.fn();
  await show({ onclick, "aria-expanded": true });
  await userEvent.click(button);
  expect(onclick).toHaveBeenCalledOnce();
  await expect.element(button).toHaveAttribute("aria-expanded", "true");
});

it("inactive の間は、押せないと伝え、押しても何もしない。押しは下へ素通りさせず、ボタンで受ける。指の形のカーソルにしない", async () => {
  const onclick = vi.fn();
  const { rerender } = await show({ onclick, inactive: true });
  await expect.element(button).toHaveAttribute("aria-disabled", "true");
  // disabled にはしない(押した後に押せなくすると、選択がボタンから外れるため)
  expect((button.element() as HTMLButtonElement).disabled).toBe(false);
  await button.click({ force: true });
  expect(onclick).not.toHaveBeenCalled();
  const box = button.element().getBoundingClientRect();
  const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
  expect(button.element().contains(hit)).toBe(true);
  await userEvent.hover(button, { force: true });
  expect(getComputedStyle(button.element()).cursor).toBe("default");

  await rerender({ inactive: false });
  await expect.element(button).toHaveAttribute("aria-disabled", "false");
  await button.click();
  expect(onclick).toHaveBeenCalledOnce();
});

it("押せない理由を伝える処理(oninactiveclick)は、inactive の間だけ、押したときの処理の代わりに呼ぶ", async () => {
  const onclick = vi.fn();
  const oninactiveclick = vi.fn();
  const { rerender } = await show({ onclick, oninactiveclick, inactive: true });
  await button.click({ force: true });
  expect(oninactiveclick).toHaveBeenCalledOnce();
  expect(onclick).not.toHaveBeenCalled();

  await rerender({ inactive: false });
  await button.click();
  expect(onclick).toHaveBeenCalledOnce();
  expect(oninactiveclick).toHaveBeenCalledOnce();
});

it.each([
  ["ghost", "sm"],
  ["ghost", "md"],
  ["thumbnail", "sm"],
  ["viewer", "md"],
] as const)(
  "busy の間は、アイコンを、同じ大きさの回る印に替え、読み上げにも待っていると伝える。ボタンの大きさは変えない(%s, %s)",
  async (variant, size) => {
    const { rerender } = await show({ variant, size });
    const idle = placement(button.element());
    const icon = button.element().querySelector("svg")!.getBoundingClientRect();
    await rerender({ busy: true });
    expect(button.element().querySelector("svg")).toBeNull();
    await expect.element(button).toHaveAttribute("aria-busy", "true");
    // 替えた印が、アイコンの場所に、アイコンと同じ大きさで見えている
    const mark = spinner(button.element())!.getBoundingClientRect();
    expect([mark.x, mark.y, mark.width, mark.height]).toEqual([
      icon.x,
      icon.y,
      icon.width,
      icon.height,
    ]);
    expect(placement(button.element())).toEqual(idle);
  },
);

it.each([
  ["ghost", "いつもの文字の色", "var(--color-base-content)"],
  ["thumbnail", "いつもの文字の色", "var(--color-base-content)"],
  ["viewer", "大きく見る画面の文字と同じ白", "white"],
] as const)(
  "busy の印は、押せない(inactive)間も、薄い色にしない(薄いと見えないため。%s では、%s)",
  async (variant, _, color) => {
    await show({ variant, busy: true, inactive: true });
    const mark = spinner(button.element())!;
    expect(getComputedStyle(mark).color).toBe(cssColor(color));
    expect(getComputedStyle(button.element()).color).not.toBe(getComputedStyle(mark).color);
  },
);

it("ボタンの要素を、使う側に渡す(選んでいる場所を移すとき等)", async () => {
  let element: HTMLButtonElement | undefined;
  // 受け取り方(bind)を本物と同じにするため、渡す値を作り直さずにそのまま渡す
  await render(IconButton, {
    label: "削除",
    size: "sm",
    icon: XIcon,
    get element() {
      return element;
    },
    set element(value) {
      element = value;
    },
  });
  expect(element).toBe(button.element());
});
