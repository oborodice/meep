// ブラウザのテストで、利用者がブラウザの設定で選ぶ文字の大きさ(px。既定は16)を変える。テストの終わりに戻す。
// <html> の font-size を変えるのとは違い、画面の幅の条件(@media・matchMedia)の rem も、この大きさで測られる
import { onTestFinished } from "vitest";
import { chromium } from "./chromium";

const DEFAULT_TEXT_SIZE = 16;

export async function setBrowserTextSize(size: number): Promise<void> {
  const session = chromium();
  const set = (standard: number) => session.send("Page.setFontSizes", { fontSizes: { standard } });
  await set(size);
  onTestFinished(async () => {
    await set(DEFAULT_TEXT_SIZE);
  });
}
