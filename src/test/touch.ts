// ブラウザのテストで、マウスを乗せられない画面(スマホ。`(hover: none)`)にする。テストの終わりに戻す。
// Chromium の操作の窓口(CDP)の、タッチの画面のまね(開発者ツールの端末のまねと同じもの)を使う。
// CSSのメディアの条件(`@media` の `hover` 等)を直接替える `Emulation.setEmulatedMedia` では、`hover` は替わらなかった(2026-12-07に確かめた)
import { onTestFinished } from "vitest";
import { cdp } from "vitest/browser";

// 窓口のうち、使う分(理由は ime.ts と同じ)
type ChromiumSession = { send(method: string, params: Record<string, unknown>): Promise<unknown> };

export async function emulateTouchScreen(): Promise<void> {
  const session = cdp() as unknown as ChromiumSession;
  await session.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  onTestFinished(async () => {
    await session.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  });
}
