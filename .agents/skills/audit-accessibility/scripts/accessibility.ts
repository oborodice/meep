// 監査のエージェントが、動かしたアプリをキーボードでたどり、読み上げに渡るものを見るための道具。使い方は ../SKILL.md。
import type { BrowserContext, BrowserContextOptions, Locator, Page } from "playwright";
import { devtoolsOf, newDevice, SETTLE_MS, type Browser } from "../../audit/scripts/app/app.ts";
import { addContrastRatio, type Pixel } from "../../audit/scripts/contrast-ratio.ts";
import { addIsClear } from "../../audit/scripts/is-clear.ts";
import { addIsInert } from "../../audit/scripts/is-inert.ts";
import { addTopAt, type TopAt } from "../../audit/scripts/top-at.ts";

declare global {
  interface Window {
    // 読み上げの囲みに入った文(recordAnnouncements が貯め、announced が取り出す)
    announced: string[];
    // 画面の中で動く、下の関数が共に使うもの(addHelpers が用意する)
    pointsSeen: (topAt: TopAt, element: Element) => number;
  }
}

// 画面の中で動く(外の値は使えない)
function addHelpers(): void {
  // 9点のうち、何かに隠れずに見えている数
  window.pointsSeen = (topAt, element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    // 端に寄せすぎると、丸いボタンの角の外に当たる
    const parts = [0.2, 0.5, 0.8];
    const points = parts.flatMap((x) => parts.map((y) => [left + width * x, top + height * y]));
    return points.filter(([x, y]) => element.contains(topAt(element, x, y))).length;
  };
}

// 画面の中で動く(外の値は使えない)
function recordAnnouncements(): void {
  window.announced = [];
  const REGIONS = "[role=status], [role=alert], [role=log], [aria-live]";
  const isHidden = (node: Node) =>
    Boolean((node instanceof Element ? node : node.parentElement)?.closest("[aria-hidden=true]"));
  const record = (region: Element, arrival = "") => {
    const copy = region.cloneNode(true) as Element;
    for (const hidden of copy.querySelectorAll("[aria-hidden=true]")) hidden.remove();
    const text = copy.textContent.trim();
    const note = window.isInert(region) ? "inert, not read: " : arrival;
    if (text) window.announced.push(`${note}${region.role ?? region.ariaLive}: ${text}`);
  };
  new MutationObserver((records) => {
    const changed = new Set<Element>();
    for (const { type, target, addedNodes } of records) {
      const entered = (type === "childList" ? [...addedNodes] : [target]).filter(
        (node) => !isHidden(node),
      );
      if (entered.length === 0) continue;
      const region = (target instanceof Element ? target : target.parentElement)?.closest(REGIONS);
      if (region) changed.add(region);
      for (const node of entered) {
        if (!(node instanceof Element)) continue;
        const arrived = [node, ...node.querySelectorAll(REGIONS)];
        for (const added of arrived)
          if (added.matches(REGIONS)) record(added, "arrived with its text, may not be read: ");
      }
    }
    for (const region of changed) record(region);
  }).observe(document, { subtree: true, childList: true, characterData: true });
}

// 読み上げの囲みに入った文を記録する端末。options は Playwright の newContext に渡す
export async function newWatchedDevice(
  browser: Browser,
  options: BrowserContextOptions = {},
): Promise<BrowserContext> {
  const device = await newDevice(browser, {
    viewport: { width: 1200, height: 800 },
    // Service Worker が受け持つ通信は、device.route で差し替えられないため
    serviceWorkers: "block",
    // 文字の間を広げる等の CSS を、tab.addStyleTag で足せるように
    bypassCSP: true,
    ...options,
  });
  await device.addInitScript(addIsInert);
  await device.addInitScript(addContrastRatio);
  await device.addInitScript(addIsClear);
  await device.addInitScript(addTopAt);
  await device.addInitScript(addHelpers);
  await device.addInitScript(recordAnnouncements);
  return device;
}

// どの要素にも付いていて何も分からない項目と、ID だけの項目(説明は description に書く)
const USUAL = ["focusable", "settable", "editable", "atomic", "relevant", "describedby"];
const MAX_VALUE = 60;

// Chromium が読み上げに渡す木を、1つ1行で書き出す
export async function tree(tab: Page): Promise<string> {
  const { nodes } = await (await devtoolsOf(tab)).send("Accessibility.getFullAXTree");
  type Node = (typeof nodes)[number];
  const byId = new Map(nodes.map((node) => [node.nodeId, node]));
  const lines: string[] = [];

  function write(node: Node, depth: number, parentName: string): void {
    const role: string = node.role?.value ?? "";
    const name: string = node.name?.value ?? "";
    const states = (node.properties ?? [])
      .filter(({ name, value }) => !USUAL.includes(name) && value.value && value.value !== "false")
      .map(({ name, value }) => `${name}=${value.value}`);
    const value = String(node.value?.value ?? "");
    if (value) states.push(`value=${JSON.stringify(value.slice(0, MAX_VALUE))}`);
    if (node.description?.value)
      states.push(`description=${JSON.stringify(node.description.value)}`);
    // 親の名前と同じ文字・何も伝えない囲みは書かず、中だけを書く
    const skipped =
      node.ignored ||
      (role === "StaticText" && name === parentName) ||
      (role === "generic" && !name && states.length === 0);
    if (!skipped) lines.push([" ".repeat(depth) + role, JSON.stringify(name), ...states].join(" "));
    // 文字の中は行ごとの切れ端で、入力欄の中は値と同じ
    if (role === "StaticText" || role === "textbox") return;
    for (const id of node.childIds ?? []) {
      const child = byId.get(id);
      if (child) write(child, skipped ? depth : depth + 1, skipped ? parentName : name);
    }
  }
  write(nodes[0], 0, "");
  return lines.join("\n");
}

// 選んでいる所: 木での行、位置と大きさ、何かに隠れずに見えている所(9点のうちいくつか)
export async function focused(tab: Page): Promise<string> {
  const node = (await tree(tab)).split("\n").findLast((line) => line.includes(" focused=true"));
  const place = await tab.evaluate(() => {
    const element = document.activeElement ?? document.body;
    const { left, top, width, height } = element.getBoundingClientRect();
    const box = [left, top, width, height].map(Math.round).join(" ");
    const seen = window.withTopAt((topAt) => window.pointsSeen(topAt, element));
    return `<${element.localName}> at ${box}, ${seen} of 9 points seen`;
  });
  return `${node?.trim() ?? "not in the tree"} ${place}`;
}

// キーを押し、始まった動きを待って、選んでいる所を返す
export async function press(tab: Page, key: string): Promise<string> {
  await tab.keyboard.press(key);
  await tab.waitForTimeout(SETTLE_MS);
  return `${key} -> ${await focused(tab)}`;
}

// 操作するもの(今は押せなくしたものも)のうち、画面をそこまで送っても、選んでも、9点のどこかが切れているか隠れているもの
export async function coveredControls(tab: Page): Promise<string[]> {
  return tab.evaluate(() => {
    const bringIntoView = (control: HTMLElement) => {
      control.scrollIntoView({ block: "center", behavior: "instant" });
      // はみ出しを隠す囲みは、人には送れないため、元の位置に戻す
      for (let e = control.parentElement; e; e = e.parentElement)
        if (getComputedStyle(e).overflow === "hidden") e.scrollTo(0, 0);
    };
    const controls = [
      ...document.querySelectorAll<HTMLElement>("a, button, input, textarea, select"),
    ].filter(
      (control) =>
        control.checkVisibility({ visibilityProperty: true }) && !window.isInert(control),
    );
    // topAt の用意は、要素が多いと遅いため、1度の用意で全部を見る
    const partlySeen = window.withTopAt((topAt) =>
      controls.filter((control) => {
        bringIntoView(control);
        // 大きさのないものには、隠れる所がない
        const { width, height } = control.getBoundingClientRect();
        return width > 0 && height > 0 && window.pointsSeen(topAt, control) < 9;
      }),
    );
    return partlySeen.flatMap((control) => {
      // 選んでいる間だけ出るものは、選べば見える
      const before = document.activeElement as HTMLElement | null;
      // 上で最後のものまで送ったため、送り直す
      bringIntoView(control);
      control.focus({ preventScroll: true });
      // 選ぶと、押しを通すかも変わりうるため、用意し直す
      const seen = window.withTopAt((topAt) => window.pointsSeen(topAt, control));
      control.blur();
      before?.focus({ preventScroll: true });
      const name = control.ariaLabel ?? control.textContent.trim().slice(0, 30);
      return seen < 9 ? [`<${control.localName}> ${name}, ${seen} of 9 points seen`] : [];
    });
  });
}

// 今動いているもの(動いている項目かアニメーションの名前と、要素の頭)。操作のすぐ後に呼ぶ
export async function animations(tab: Page): Promise<string[]> {
  return tab.evaluate(() =>
    document.getAnimations().map((animation) => {
      const { target } = animation.effect as KeyframeEffect;
      const what =
        animation instanceof CSSTransition
          ? animation.transitionProperty
          : (animation as CSSAnimation).animationName;
      return `${what} ${target?.outerHTML.slice(0, 80)}`;
    }),
  );
}

// 文字と行の間を、WCAG 1.4.12 の広さにする
export async function widenSpacing(tab: Page): Promise<void> {
  await tab.addStyleTag({
    content: `* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important }
      p { margin-bottom: 2em !important }`,
  });
}

// 前に呼んでから、読み上げの囲み(status・alert 等)に入った文
export async function announced(tab: Page): Promise<string[]> {
  return tab.evaluate(() => window.announced.splice(0));
}

// selector に当たる要素の色と、その真ん中の後ろに塗られている色のコントラスト比。低い順。
// 文字の色(color)は、自分の文字を持つ要素と、アイコン(svg)だけを測る。placeholder は、出ている案内の文字の色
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
        const text = element.textContent.trim() || element.getAttribute("placeholder") || "";
        return `<${element.localName}> ${button?.ariaLabel ?? text.slice(0, 30)}${disabled}`;
      }

      const found: { ratio: number; name: string }[] = [];
      const measure = (element: Element) => {
        if (ofText && !hasText(element)) return;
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
