// 監査のエージェントが、読み上げの囲み(status・alert 等)に入った文を知るための道具。使い方は ../SKILL.md
import type { Page } from "playwright";

declare global {
  interface Window {
    // 読み上げの囲みに入った文(recordAnnouncements が貯め、announced が取り出す)
    announced: string[];
  }
}

// 画面の中で動く(外の値は使えない)。addIsInert(is-inert.ts)も要る。どちらも newWatchedDevice(accessibility.ts)が仕掛ける
export function recordAnnouncements(): void {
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

// 前に呼んでから、読み上げの囲み(status・alert 等)に入った文
export async function announced(tab: Page): Promise<string[]> {
  return tab.evaluate(() => window.announced.splice(0));
}
