// 監査のエージェントが、今の画面を測るための道具。押せる大きさ・隠れた文字・切れた文字・わずかなずれ・動いた物・
// 状態による見た目の違い・2つの点の色の差。よいかどうかは決めない。使い方は ../SKILL.md
import type { Locator, Page } from "playwright";
import { SETTLE_MS } from "../../audit/scripts/app/app.ts";
import { addContrastRatio } from "../../audit/scripts/contrast-ratio.ts";
import { addIsClear } from "../../audit/scripts/is-clear.ts";
import { addIsInert } from "../../audit/scripts/is-inert.ts";
import { addTopAt } from "../../audit/scripts/top-at.ts";

// 見えている文字の1行
interface TextLine {
  element: Element;
  text: string;
  // 囲みに切られずに残る所
  box: { left: number; right: number; top: number; bottom: number };
  // 切られた側と、続きの印があるか
  cut?: string;
}

declare global {
  interface Window {
    // 下の関数が共に使うもの(addLookHelpers が用意する)
    look: {
      controls: () => HTMLElement[];
      textLines: (within?: Element) => TextLine[];
      isShown: (element: Element) => boolean;
      nameOf: (element: Element) => string;
    };
    // 前に呼んでから動いた物(watchShifts が用意する)
    takeShifts: () => string[];
    // 今の画面を描き終えるまで待つ(watchShifts が用意する)
    painted: () => Promise<void>;
    // 絵(base64 の PNG)の画素の色(comparePictures が用意する)
    pixelsOf: (png: string) => Promise<Uint8ClampedArray>;
  }
}

// 画面の中で動く(外の値は使えない)
function addLookHelpers(): void {
  const isShown = (element: Element) => {
    if (!element.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
    if (window.isInert(element)) return false;
    // 読み上げのためだけの文字は、1px の囲みに切り取ってある
    for (let e: Element | null = element; e; e = e.parentElement)
      if (e.clientWidth <= 1 && getComputedStyle(e).overflow === "hidden") return false;
    return true;
  };
  const nameOf = (element: Element) => {
    const text = element.ariaLabel ?? element.textContent.trim().replace(/\s+/g, " ");
    return `<${element.localName}> ${text.slice(0, 30)}`.trim();
  };
  const controls = () =>
    [
      ...document.querySelectorAll<HTMLElement>(
        ":is(a[href], button, input, textarea, select, [role=button]):not([tabindex='-1'])",
      ),
    ].filter(isShown);
  // 行の四角を、囲みに切られた残りにする。1px までのはみ出しは、端数の丸めで出るため、切れたとみなさない。
  // 何度も切られたら、残りを切った一番外側だけを覚える(内側の … も切られているため)
  const clip = (element: Element, line: DOMRect): Pick<TextLine, "box" | "cut"> => {
    const { left, right, top, bottom } = line;
    const box = { left, right, top, bottom };
    let cut: string | undefined;
    for (let e: Element | null = element; e && e !== document.body; e = e.parentElement) {
      const { overflowX, overflowY, textOverflow, webkitLineClamp, position } = getComputedStyle(e);
      const edge = e.getBoundingClientRect();
      const across = overflowX !== "visible" && box.right > edge.right + 1;
      // 上下は、中を送って見られる囲みを除く
      const down = ["hidden", "clip"].includes(overflowY) && box.bottom > edge.bottom + 1;
      if (across || down) {
        // 決めた行数で切る line-clamp は、下を切った所に印を付ける。
        // display 等が合わずに効いていない line-clamp は、見分けない(効いているときの display の値は、Chromium の中の都合で決まるため)
        const marked = across ? textOverflow === "ellipsis" : webkitLineClamp !== "none";
        cut = `cut ${across ? "at the right" : "at the bottom"}, ${marked ? "with …" : "without a mark"}`;
      }
      if (overflowX !== "visible") {
        box.left = Math.max(box.left, edge.left);
        box.right = Math.min(box.right, edge.right);
      }
      if (overflowY !== "visible") {
        box.top = Math.max(box.top, edge.top);
        box.bottom = Math.min(box.bottom, edge.bottom);
      }
      // 画面に固定した物は、外の囲みに切られない
      if (position === "fixed") break;
    }
    return { box, cut };
  };
  // within の中に見えている文字の行。入力欄の中の文字は入らない
  const textLines = (within: Element = document.body) => {
    const lines: TextLine[] = [];
    const walker = document.createTreeWalker(within, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const { parentElement: element, textContent } = walker.currentNode;
      const text = textContent?.trim();
      if (!element || !text || !isShown(element)) continue;
      if (window.isClear(getComputedStyle(element).color)) continue;
      const range = document.createRange();
      range.selectNodeContents(walker.currentNode);
      for (const box of range.getClientRects())
        lines.push({ element, text: text.slice(0, 30), ...clip(element, box) });
    }
    return lines;
  };
  window.look = { controls, textLines, isShown, nameOf };
}

// 画面の中で動く道具を用意してから、use を画面の中で動かす
async function inPage<T, A>(tab: Page, use: (arg: A) => T | Promise<T>, arg: A): Promise<T> {
  await tab.evaluate(addIsInert);
  await tab.evaluate(addIsClear);
  await tab.evaluate(addTopAt);
  await tab.evaluate(addLookHelpers);
  return tab.evaluate(use as (arg: unknown) => T | Promise<T>, arg);
}

// 押せる範囲の幅か高さが、least(px。既定は src/app.css の --spacing-touch)に足りないもの。見た目の大きさではなく、押して届く所を1pxずつ測る
export async function smallTargets(tab: Page, least = 44): Promise<string[]> {
  return inPage(
    tab,
    (least) =>
      window.look.controls().flatMap((control) => {
        // 文の中のリンクは、文字の大きさのままでよい(docs/UI.md)
        const inSentence =
          control.matches(".link") && control.parentElement!.textContent !== control.textContent;
        if (inSentence) return [];
        control.scrollIntoView({ block: "center", behavior: "instant" });
        const { left, top, width, height } = control.getBoundingClientRect();
        const [x, y] = [left + width / 2, top + height / 2];
        const hits = (x: number, y: number) => {
          const hit = document.elementFromPoint(x, y);
          return (
            hit !== null && (control.contains(hit) || hit.closest("label")?.control === control)
          );
        };
        // 真ん中に届かないものは、隠れている(coveredText とほかの担当が見る)
        if (!hits(x, y)) return [];
        const reach = (dx: number, dy: number) => {
          let steps = 0;
          while (hits(x + dx * (steps + 1), y + dy * (steps + 1))) steps += 1;
          return steps;
        };
        const across = reach(-1, 0) + reach(1, 0) + 1;
        const down = reach(0, -1) + reach(0, 1) + 1;
        // 1px の間の数え方で、半端な所にある物は、1px まで小さく出る
        if (across + 1 >= least && down + 1 >= least) return [];
        return [`${window.look.nameOf(control)}: ${across} × ${down}`];
      }),
    least,
  );
}

// 画面をそこまで送っても、ほかの物の下になる文字と、それを隠している物
export async function coveredText(tab: Page): Promise<string[]> {
  return inPage(
    tab,
    () => {
      const found = new Set<string>();
      const isWithin = (element: Element, x: number, y: number) => {
        const { left, right, top, bottom } = element.getBoundingClientRect();
        return left <= x && x <= right && top <= y && y <= bottom;
      };
      const elements = new Set(window.look.textLines().map(({ element }) => element));
      window.withTopAt((topAt) => {
        for (const element of elements) {
          element.scrollIntoView({ block: "center", behavior: "instant" });
          for (const line of window.look
            .textLines(element)
            .filter((line) => line.element === element)) {
            const { left, right, top, bottom } = line.box;
            if (right <= left || bottom <= top) continue;
            for (const part of [0.1, 0.5, 0.9]) {
              const [x, y] = [left + (right - left) * part, (top + bottom) / 2];
              const hit = topAt(element, x, y);
              // 自分に当たれば、上には何もない
              if (!hit || element.contains(hit)) continue;
              // 枠からはみ出した文字の所では、上に何もなくても、自分ではなく、囲む物に当たる
              if (hit.contains(element) && !isWithin(element, x, y)) continue;
              // 同じボタンの中の物は、組にして見せている
              if (element.closest("button, a, label")?.contains(hit)) continue;
              found.add(`${line.text} is under ${window.look.nameOf(hit)}`);
            }
          }
        }
      });
      return [...found];
    },
    undefined,
  );
}

// 囲みに切られた文字・枠に入り切らない文字・画面の右にはみ出した物
export async function cutText(tab: Page): Promise<string[]> {
  return inPage(
    tab,
    () => {
      const found = new Set<string>();
      for (const { text, box, cut } of window.look.textLines()) {
        if (cut) found.add(`${text}: ${cut}`);
        if (box.right > document.documentElement.clientWidth + 1)
          found.add(`${text}: beyond the right edge of the screen`);
      }
      const canvas = document.createElement("canvas").getContext("2d")!;
      for (const field of window.look.controls()) {
        if (!field.matches("input, textarea, select")) continue;
        const { value, placeholder } = field as HTMLInputElement;
        const { font, paddingLeft, paddingRight } = getComputedStyle(field);
        canvas.font = font;
        const room = field.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
        const shown =
          field instanceof HTMLSelectElement
            ? field.selectedOptions[0]?.label
            : value || placeholder;
        if (field.localName !== "textarea" && shown && canvas.measureText(shown).width > room + 1)
          found.add(
            `${window.look.nameOf(field)}: "${shown.slice(0, 30)}" is wider than its field`,
          );
        if (field.localName === "textarea" && field.scrollHeight > field.clientHeight + 1)
          found.add(`${window.look.nameOf(field)}: holds more than its height shows`);
      }
      const { scrollWidth, clientWidth } = document.documentElement;
      if (scrollWidth > clientWidth)
        found.add(`The page is ${scrollWidth - clientWidth}px wider than the screen`);
      return [...found];
    },
    undefined,
  );
}

// 横か縦に並んだ隣どうしで、端も真ん中もそろわず、most(px)までずれているもの。
// 既定は、余白の刻み(Tailwind の 1 = 4px)。それより大きい差は、わざと空けた余白とみなす
export async function nearlyAligned(tab: Page, most = 4): Promise<string[]> {
  return inPage(
    tab,
    (most) => {
      const found = new Set<string>();
      for (const box of document.querySelectorAll("*")) {
        const { display, flexDirection } = getComputedStyle(box);
        if (!/flex|grid/.test(display) || !window.look.isShown(box)) continue;
        const across = !flexDirection.startsWith("column");
        const parts = [...box.children].filter(
          (part) =>
            window.look.isShown(part) &&
            !["absolute", "fixed"].includes(getComputedStyle(part).position) &&
            part.getBoundingClientRect().width > 0,
        );
        for (const [i, part] of parts.slice(1).entries()) {
          const [a, b] = [parts[i].getBoundingClientRect(), part.getBoundingClientRect()];
          const [start, end] = across ? (["top", "bottom"] as const) : (["left", "right"] as const);
          // 折り返してほかの行に回ったものは、比べない
          if (across && (b.top >= a.bottom || a.top >= b.bottom)) continue;
          const offsets = [
            a[start] - b[start],
            a[end] - b[end],
            (a[start] + a[end] - b[start] - b[end]) / 2,
          ].map(Math.abs);
          const least = Math.min(...offsets);
          // 0.5px までは、端数の丸めで出る
          if (least > 0.5 && least <= most)
            found.add(
              `${window.look.nameOf(parts[i])} and ${window.look.nameOf(part)}: ${least.toFixed(1)}px off`,
            );
        }
      }
      return [...found];
    },
    most,
  );
}

// 今から、位置の動いた物を覚える。返す関数を呼ぶと、前に呼んでから動いた物を返す。
// 画面を送ったことによる動きと、transform による動きは入らない(Chromium の layout-shift の数え方)
export async function watchShifts(tab: Page): Promise<() => Promise<string[]>> {
  await inPage(
    tab,
    async () => {
      type Shift = PerformanceEntry & {
        hadRecentInput: boolean;
        sources: { node?: Node; previousRect: DOMRect; currentRect: DOMRect }[];
      };
      const shifts: string[] = [];
      const keep = (entries: PerformanceEntry[]) => {
        for (const { hadRecentInput, sources } of entries as Shift[])
          for (const { node, previousRect: from, currentRect: to } of sources) {
            const element = node instanceof Element ? node : node?.parentElement;
            const name = element ? window.look.nameOf(element) : "(gone)";
            const place = ({ x, y, width, height }: DOMRect) => [x, y, width, height].join(" ");
            const cause = hadRecentInput ? "just after input" : "by itself";
            shifts.push(`${name}: ${place(from)} -> ${place(to)}, ${cause}`);
          }
      };
      const observer = new PerformanceObserver((list) => keep(list.getEntries()));
      window.takeShifts = () => {
        // 描き終えても、まだ届いていないことがある
        keep(observer.takeRecords());
        return shifts.splice(0);
      };
      // 2度目の知らせは、1度目に描いた後に来る
      window.painted = () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
      // 一度も描いていない物は、動いたことにならない
      await window.painted();
      observer.observe({ type: "layout-shift" });
    },
    undefined,
  );
  return () =>
    tab.evaluate(async () => {
      await window.painted();
      return window.takeShifts();
    });
}

// 画面の中で動く(外の値は使えない)
function addPixelsOf(): void {
  window.pixelsOf = async (png) => {
    const response = await fetch(`data:image/png;base64,${png}`);
    const image = await createImageBitmap(await response.blob());
    const context = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, image.width, image.height).data;
  };
}

type Clip = { x: number; y: number; width: number; height: number };
const shoot = async (tab: Page, clip: Clip) => (await tab.screenshot({ clip })).toString("base64");

// 2枚の絵を、compare で比べる。アプリの CSP は data: を読ませないため、何もないページの中で動かす
async function comparePictures<T>(
  tab: Page,
  pictures: [string, string],
  compare: (pictures: [string, string]) => Promise<T>,
): Promise<T> {
  const blank = await tab.context().newPage();
  try {
    await blank.evaluate(addContrastRatio);
    await blank.evaluate(addPixelsOf);
    return await blank.evaluate(compare, pictures);
  } finally {
    await blank.close();
  }
}

// 影や、選んだときの外側の線(太さと間が2px ずつ。src/app.css)も入るように、要素の周りも撮る幅
const AROUND = 6;

// act の前と後で、target とその周りがどれだけ変わって見えるか。変わった画素の割合と、一番変わった画素の前後のコントラスト比
export async function lookChange(target: Locator, act: () => Promise<unknown>): Promise<string> {
  const tab = target.page();
  // 画面の外にあるものは撮れない
  await target.scrollIntoViewIfNeeded();
  await tab.waitForTimeout(SETTLE_MS);
  const box = await target.boundingBox();
  if (!box) throw new Error("Nothing to look at");
  const clip = {
    x: box.x - AROUND,
    y: box.y - AROUND,
    width: box.width + AROUND * 2,
    height: box.height + AROUND * 2,
  };
  const before = await shoot(tab, clip);
  await act();
  await tab.waitForTimeout(SETTLE_MS);
  return comparePictures(tab, [before, await shoot(tab, clip)], async (pictures) => {
    const [before, after] = await Promise.all(pictures.map(window.pixelsOf));
    let changed = 0;
    let most = 1;
    for (let i = 0; i < before.length; i += 4) {
      if ([0, 1, 2].every((k) => before[i + k] === after[i + k])) continue;
      changed += 1;
      const pair = [before.subarray(i, i + 4), after.subarray(i, i + 4)] as const;
      most = Math.max(most, window.contrastRatio(...pair));
    }
    const share = Math.round((changed / (before.length / 4)) * 100);
    return changed === 0
      ? "nothing changed"
      : `${share}% of the pixels changed, by up to ${most.toFixed(2)}:1`;
  });
}

type Point = [x: number, y: number];

// 今の画面の2つの点(左上からの px)の色の、コントラスト比
export async function contrastBetween(tab: Page, a: Point, b: Point): Promise<number> {
  const at = ([x, y]: Point) => shoot(tab, { x, y, width: 1, height: 1 });
  return comparePictures(tab, [await at(a), await at(b)], async (pictures) => {
    const [a, b] = await Promise.all(pictures.map(window.pixelsOf));
    return window.contrastRatio(a.subarray(0, 4), b.subarray(0, 4));
  });
}
