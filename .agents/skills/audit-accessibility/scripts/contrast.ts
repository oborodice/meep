// 監査のエージェントが、今の画面のコントラスト比を測るための道具。newWatchedDevice(accessibility.ts)の端末で使う。
// 使い方は ../SKILL.md
import type { Locator, Page } from "playwright";
import { SETTLE_MS } from "../../audit/scripts/app/app.ts";
import type { Pixel } from "../../audit/scripts/contrast-ratio.ts";

// selector に当たる要素の色と、その真ん中の後ろに塗られている色のコントラスト比。低い順。
// 文字の色(color)は、自分の文字を持つ要素と、アイコン(svg)だけを測る。placeholder は、出ている案内の文字の色。
// 線の色(borderTopColor、outlineColor)は、その線を引いている要素だけを測る
export async function contrast(
  tab: Page,
  selector: string,
  property: "color" | "placeholder" | "borderTopColor" | "outlineColor" = "color",
): Promise<string[]> {
  // 出てくる途中の薄い色を測らないように
  await tab.waitForTimeout(SETTLE_MS);
  return tab.evaluate(
    ([selector, property]) => {
      type Layer = { color: string; opacity: number };
      const VISIBLE = { visibilityProperty: true, opacityProperty: true };
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d", { willReadFrequently: true })!;
      // 下から順に塗り重ねた色(一番下は白い紙)
      function paint(layers: Layer[]): Pixel {
        for (const { color, opacity } of [{ color: "white", opacity: 1 }, ...layers]) {
          context.globalAlpha = opacity;
          context.fillStyle = color;
          context.fillRect(0, 0, 1, 1);
        }
        return context.getImageData(0, 0, 1, 1).data;
      }
      function hasText(element: Element): boolean {
        if (property === "placeholder") return element.matches(":placeholder-shown");
        if (element.localName === "svg") return true;
        if (element.matches("input, textarea, select"))
          return (element as HTMLInputElement).value !== "";
        return [...element.childNodes].some(
          (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
        );
      }

      const ofText = property === "color" || property === "placeholder";
      const colorOf = (element: Element) =>
        property === "placeholder"
          ? getComputedStyle(element, "::placeholder").color
          : getComputedStyle(element)[property];
      function withAncestors(element: Element): Element[] {
        const all: Element[] = [];
        for (let e: Element | null = element; e; e = e.parentElement) all.push(e);
        return all;
      }
      // 後ろの物の薄さ。親の薄さも掛ける。element も囲む物の薄さは、文字にも同じく掛かるため、数えない
      const opacityApart = (behind: Element, element: Element) =>
        withAncestors(behind)
          .filter((e) => !e.contains(element))
          .reduce((all, e) => all * Number(getComputedStyle(e).opacity), 1);
      // 真ん中の後ろに塗られている色を、下から順に
      function layersBehind(element: Element): Layer[] {
        // 後ろに重なる、親でない要素の背景も数える。画面の外にあって分からないときは、親だけで見る
        const { left, top, width, height } = element.getBoundingClientRect();
        const stack = document.elementsFromPoint(left + width / 2, top + height / 2);
        const under = stack.includes(element)
          ? stack.slice(stack.indexOf(element))
          : withAncestors(element);
        // 線は、要素の外の面と比べる
        if (!ofText) under.shift();
        return under
          .map((e) => ({
            color: getComputedStyle(e).backgroundColor,
            opacity: opacityApart(e, element),
          }))
          .reverse();
      }
      function nameOf(element: Element): string {
        const button = element.closest("button");
        const disabled = button?.disabled || button?.ariaDisabled === "true" ? " (disabled)" : "";
        const name = button?.ariaLabel
          ? `<${element.localName}> ${button.ariaLabel}`
          : window.nameOf(element);
        return name + disabled;
      }

      // 線(border か outline)は、引いていない要素も、色を持つ
      function drawsEdge(element: Element): boolean {
        const edge = property === "outlineColor" ? "outline" : "borderTop";
        const style = getComputedStyle(element);
        return style[`${edge}Style`] !== "none" && style[`${edge}Width`] !== "0px";
      }

      const found: { ratio: number; name: string }[] = [];
      const measure = (element: Element) => {
        if (!(ofText ? hasText(element) : drawsEdge(element))) return;
        const color = colorOf(element);
        if (window.isClear(color) || !element.checkVisibility(VISIBLE)) return;
        const behind = layersBehind(element);
        const opacity = withAncestors(element).reduce(
          (all, e) => all * Number(getComputedStyle(e).opacity),
          1,
        );
        found.push({
          ratio: window.contrastRatio(paint(behind), paint([...behind, { color, opacity }])),
          name: nameOf(element),
        });
      };
      // 背景は、押しを下へ通す物のものも数える
      window.withEverythingHit(() => document.querySelectorAll(selector).forEach(measure));
      return found
        .sort((a, b) => a.ratio - b.ratio)
        .map(({ ratio, name }) => `${ratio.toFixed(2)} ${name}`);
    },
    [selector, property] as const,
  );
}

// 写真やぼかしの上の文字(かアイコン)の、一番悪い所のコントラスト比。文字を隠して撮り、後ろの画素を1つずつ文字の色と比べる
export async function contrastOnPicture(target: Locator): Promise<number> {
  await target.page().waitForTimeout(SETTLE_MS);
  // 撮った後は、文字の色が少しずつ戻ることがあるため、先に読む
  const color = await target.evaluate((element) => getComputedStyle(element).color);
  const style = "* { color: transparent !important; transition: none !important }";
  const png = (await target.screenshot({ style })).toString("base64");
  return target.page().evaluate(
    async ([color, png]) => {
      const response = await fetch(`data:image/png;base64,${png}`);
      const image = await createImageBitmap(await response.blob());
      const area = [0, 0, image.width, image.height] as const;
      const canvas = new OffscreenCanvas(image.width, image.height);
      const context = canvas.getContext("2d", { willReadFrequently: true })!;
      context.drawImage(image, 0, 0);
      const behind = context.getImageData(...area).data;
      context.fillStyle = color;
      context.fillRect(...area);
      const text = context.getImageData(...area).data;
      let worst = Infinity;
      for (let i = 0; i < text.length; i += 4) {
        const pair = [behind.subarray(i, i + 4), text.subarray(i, i + 4)] as const;
        worst = Math.min(worst, window.contrastRatio(...pair));
      }
      return worst;
    },
    [color, png],
  );
}
