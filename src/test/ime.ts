// ブラウザのテストで、本物の変換(IME)を起こし、変換中のままキーを押す。Chromium の操作の窓口(CDP)を使う
import { chromium } from "./chromium";

// 押せるキーと、CDP で送る中身
const KEYS = {
  Enter: { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 },
  Escape: { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 },
  ArrowDown: { key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40 },
};

// 選んでいる入力欄で text を変換中にし、そのまま key を押す。modifiers は CDP の数(2 は Ctrl)
export async function pressKeyWhileComposing(
  text: string,
  key: keyof typeof KEYS,
  modifiers = 0,
): Promise<void> {
  const session = chromium();
  await session.send("Input.imeSetComposition", {
    text,
    selectionStart: text.length,
    selectionEnd: text.length,
  });
  await session.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...KEYS[key], modifiers });
}

// 選んでいる入力欄で text を変換中にする
export async function startComposing(text: string): Promise<void> {
  await chromium().send("Input.imeSetComposition", {
    text,
    selectionStart: text.length,
    selectionEnd: text.length,
  });
}

// 変換中の文字を text で確定する
export async function commitComposition(text: string): Promise<void> {
  await chromium().send("Input.insertText", { text });
}
