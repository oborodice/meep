// 人のように打つための道具
// 同じ役目のものが、スキル(audit)の側にもある(中身は、それぞれが使う分だけ): どちらも、相手なしで動くように
import type { Locator } from "playwright";

// キーの間(ミリ秒)。打つ手が止まったと見なされる長さ(src/lib/memos/memos.svelte.ts の SAVE_DELAY_MS。500)より短く選んだ
const KEY_GAP_MS = 100;

// 欄の終わりに、人のように1文字ずつキーで打つ。打ち終わっても、欄から離れない
export async function typeAtEnd(field: Locator, text: string): Promise<void> {
  await field.focus();
  await field.evaluate((field: HTMLInputElement | HTMLTextAreaElement) =>
    field.setSelectionRange(field.value.length, field.value.length),
  );
  await field.page().keyboard.type(text, { delay: KEY_GAP_MS });
}
