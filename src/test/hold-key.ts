// ブラウザのテストで、キーを押し続ける(ブラウザの操作の窓口(CDP)で送る、本物のキー)。
// ただ押し続けるだけなら vitest の keyboard("{Enter>4}") でもできるが、押し始めのない繰り返し・繰り返しの前に Ctrl だけを離す・
// 繰り返しの前にほかのことをする、ができない
import { chromium } from "./chromium";

const KEYS = {
  Enter: { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" },
  Backspace: { key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 },
  Escape: { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 },
};
// 窓口に渡す、一緒に押すキーの番号
const MODIFIERS = { Control: 2, Meta: 4 };

// key を押し、繰り返しを repeats 回届けてから離す。modifier を渡すと、一緒に押し、繰り返しが始まる前に離す。
// fromElsewhere なら、押し始めは届けず、繰り返しだけを届ける(ほかの所で押し始めたとき)。beforeRepeats は、繰り返しの前にすること
export async function holdKey(
  key: keyof typeof KEYS,
  repeats: number,
  {
    modifier,
    fromElsewhere = false,
    beforeRepeats = async () => {},
  }: {
    modifier?: keyof typeof MODIFIERS;
    fromElsewhere?: boolean;
    beforeRepeats?: () => Promise<void>;
  } = {},
): Promise<void> {
  const session = chromium();
  const down = (options: { autoRepeat: boolean; modifiers?: number }) =>
    session.send("Input.dispatchKeyEvent", { type: "keyDown", ...KEYS[key], ...options });
  if (!fromElsewhere) {
    await down({ autoRepeat: false, modifiers: modifier && MODIFIERS[modifier] });
  }
  await beforeRepeats();
  for (let i = 0; i < repeats; i++) await down({ autoRepeat: true });
  await session.send("Input.dispatchKeyEvent", { type: "keyUp", ...KEYS[key] });
}
