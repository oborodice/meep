import { describe, expect, it } from "vitest";
import { contrastWithBackground } from "./test/color";

// app.css で手直ししたテーマの色を、画面に出る色で確かめる。
// アプリの色(vite.config.ts の THEME_COLOR。アイコン・スマホの上部のバーの色)
const APP_COLOR = "rgb(37, 99, 235)";

describe.each(["light", "dark"])("%s のテーマ", (theme) => {
  it("主の色のボタン(「追加」「ログイン」等)は、アプリの色で塗り、文字を読める(比4.5以上)", async () => {
    document.documentElement.dataset.theme = theme;
    const button = document.body.appendChild(document.createElement("button"));
    try {
      button.className = "btn btn-primary";
      button.textContent = "追加";
      expect(getComputedStyle(button).backgroundColor).toBe(APP_COLOR);
      expect(await contrastWithBackground(button)).toBeGreaterThanOrEqual(4.5);
    } finally {
      button.remove();
    }
  });
});
