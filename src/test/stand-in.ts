import { onTestFinished } from "vitest";

// ページに足して選んでおくボタン(開いたボタン・選び始める所等の代わり)。テストの終わりに消す
export function focusStandIn(): HTMLButtonElement {
  const button = document.body.appendChild(document.createElement("button"));
  onTestFinished(() => button.remove());
  button.focus();
  return button;
}
