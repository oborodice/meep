// ブラウザのテストで、本物の変換(IME)を起こし、変換中のままキーを押す。Chromium の操作の窓口(CDP)を使う
import { cdp } from "vitest/browser";

// 窓口のうち、使う分。窓口の型は @vitest/browser-playwright の型を読み込むと付くが、
// 読み込むと Node.js の型まで src/ に入り、src/ で Node.js を使っても型チェックで止まらなくなるため、ここに書く
type ChromiumSession = { send(method: string, params: Record<string, unknown>): Promise<unknown> };

// 押せるキーと、CDP で送る中身
const KEYS = {
  Enter: { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 },
  Escape: { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 },
};

// 選んでいる入力欄で text を変換中にし、そのまま key を押す。modifiers は CDP の数(2 は Ctrl)
export async function pressKeyWhileComposing(
  text: string,
  key: keyof typeof KEYS,
  modifiers = 0,
): Promise<void> {
  const session = cdp() as unknown as ChromiumSession;
  await session.send("Input.imeSetComposition", {
    text,
    selectionStart: text.length,
    selectionEnd: text.length,
  });
  await session.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...KEYS[key], modifiers });
}
