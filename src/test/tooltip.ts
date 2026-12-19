import { expect } from "vitest";
import { type Locator, userEvent } from "vitest/browser";
import { moveMouseAway } from "./chromium";

// ボタンの吹き出し(tooltip.ts)の名前。マウスを乗せ直して出し(前に押して消したものが残らないように)、出た文字を返す
export async function tooltipText(owner: Locator): Promise<string | null | undefined> {
  await moveMouseAway();
  await userEvent.hover(owner);
  const tip = () => owner.element().querySelector(":popover-open");
  await expect.poll(tip).not.toBeNull();
  return tip()?.textContent;
}
