import { onTestFinished } from "vitest";

// 部品の外に入力欄を置いて選ぶ(書いている途中に部品を押す、等をまねる)。
// テストの終わりに外す(最後の行で外すと、途中で落ちたときに残り、次のテストで選ばれたままになるため)
export function focusedOutsideInput<Tag extends "input" | "textarea">(
  tag: Tag,
): HTMLElementTagNameMap[Tag] {
  const element = document.body.appendChild(document.createElement(tag));
  onTestFinished(() => element.remove());
  element.focus();
  return element;
}
