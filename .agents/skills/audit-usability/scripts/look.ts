// 監査のエージェントが、今の画面を測るための道具。押せる大きさ・隠れた文字・切れた文字・わずかなずれ。
// よいかどうかは決めない。使い方は ../SKILL.md
import type { Page } from "playwright";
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
    // 下の関数と shifts.ts が使うもの(addLookHelpers が用意する)
    look: {
      controls: () => HTMLElement[];
      textLines: (within?: Element) => TextLine[];
      isShown: (element: Element) => boolean;
      nameOf: (element: Element) => string;
    };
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
  // 名札の文字。中にある欄の、自分の文字(選ぶ欄の項目等)は入れない
  const textBeside = (label: Element, field: Element) => {
    const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
    let text = "";
    while (walker.nextNode())
      if (!field.contains(walker.currentNode)) text += walker.currentNode.textContent;
    return text.trim();
  };
  const nameOf = (element: Element) => {
    // labels があるのは、欄とボタンだけ
    const label = (element as Partial<HTMLInputElement>).labels?.[0];
    const named = (label && textBeside(label, element)) || element.textContent;
    const text = element.ariaLabel ?? named.trim().replace(/\s+/g, " ");
    if (text) return `<${element.localName}> ${text.slice(0, 30)}`;
    // 名前のない欄どうしを、見分けられるように
    const marks = ["id", "name", "type", "placeholder"]
      .filter((name) => element.hasAttribute(name))
      .map((name) => ` ${name}="${element.getAttribute(name)}"`);
    return `<${element.localName}${marks.join("")}>`;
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
export async function inPage<T, A>(tab: Page, use: (arg: A) => T | Promise<T>, arg: A): Promise<T> {
  await tab.evaluate(addIsInert);
  await tab.evaluate(addIsClear);
  await tab.evaluate(addTopAt);
  await tab.evaluate(addLookHelpers);
  return tab.evaluate(use as (arg: unknown) => T | Promise<T>, arg);
}

// 押せる範囲の幅か高さが、least(px。既定は、criteria の usability.md の U15)に足りないもの。見た目の大きさではなく、押して届く所を1pxずつ測る
export async function smallTargets(tab: Page, least = 44): Promise<string[]> {
  return inPage(
    tab,
    (least) =>
      window.look.controls().flatMap((control) => {
        // 文の中のリンクは、広げると前後の行に重なるため、見ない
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
        // 印を付ける欄の値は、画面に出ない
        if (!field.matches("input:not([type=checkbox], [type=radio]), textarea, select")) continue;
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
