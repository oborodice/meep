import { beforeEach, expect, it, onTestFinished } from "vitest";
import { holdKey } from "../test/hold-key";
import { ignoreHeldEscape } from "./held-escape";

let stop: () => void;
beforeEach(() => {
  stop = ignoreHeldEscape();
  onTestFinished(stop);
});

// 入力欄を選び、そこに届いたキーの回数を数える
function countKeys() {
  const field = document.body.appendChild(document.createElement("input"));
  onTestFinished(() => field.remove());
  const counted = { field, keys: 0 };
  field.addEventListener("keydown", () => counted.keys++);
  field.focus();
  return counted;
}

it("押し続けても、届くのは1度だけ。押し直せば、また届く", async () => {
  const counted = countKeys();
  await holdKey("Escape", 3);
  expect(counted.keys).toBe(1);
  await holdKey("Escape", 0);
  expect(counted.keys).toBe(2);
});

it("ほかのキーは、押し続けたら続ける", async () => {
  const counted = countKeys();
  await holdKey("Backspace", 2);
  expect(counted.keys).toBe(3);
});

it.each([
  ["変換中", { isComposing: true }],
  // Safari は、変換を終えるキーを、変換が終わった後に届ける
  ["変換を終えるキー", { keyCode: 229 }],
])("変換のためのキーは、止めない(%s)", (_, ofIme) => {
  const counted = countKeys();
  const repeat = { key: "Escape", repeat: true, bubbles: true, cancelable: true };
  const ime = new KeyboardEvent("keydown", { ...repeat, ...ofIme });
  counted.field.dispatchEvent(ime);
  expect([counted.keys, ime.defaultPrevented]).toEqual([1, false]);
});

it("見張りをやめたら、止めない", async () => {
  stop();
  const counted = countKeys();
  await holdKey("Escape", 3);
  expect(counted.keys).toBe(4);
});
