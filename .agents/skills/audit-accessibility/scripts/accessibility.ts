// 監査のエージェントが、動かしたアプリをキーボードでたどり、読み上げに渡るものを見るための道具。使い方は ../SKILL.md。
import type { BrowserContext, BrowserContextOptions, Page } from "playwright";
import { devtoolsOf, newDevice, SETTLE_MS, type Browser } from "../../audit/scripts/app/app.ts";
import { addContrastRatio } from "../../audit/scripts/contrast-ratio.ts";
import { addIsClear } from "../../audit/scripts/is-clear.ts";
import { addIsInert } from "../../audit/scripts/is-inert.ts";
import { addNameOf } from "../../audit/scripts/name-of.ts";
import { addTopAt, type TopAt } from "../../audit/scripts/top-at.ts";
import { recordAnnouncements } from "./announcements.ts";

declare global {
  interface Window {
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
  await device.addInitScript(addNameOf);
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
      return seen < 9 ? [`${window.nameOf(control)}, ${seen} of 9 points seen`] : [];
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
