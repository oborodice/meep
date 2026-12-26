import { beforeEach, expect, it, onTestFinished } from "vitest";
import { userEvent } from "vitest/browser";
import { holdKey } from "../test/hold-key";
import { ignoreHeldEnter } from "./held-enter";

let stop: () => void;
beforeEach(() => {
  stop = ignoreHeldEnter();
  onTestFinished(stop);
});

// ページに要素を足す。押した(click)回数を数える
function place<K extends keyof HTMLElementTagNameMap>(tag: K) {
  const element = document.body.appendChild(document.createElement(tag));
  onTestFinished(() => element.remove());
  const counted = { element, clicks: 0 };
  element.addEventListener("click", () => counted.clicks++);
  return counted;
}

it("ボタンで押し続けても、押すのは1度だけ。押し直せば、また押す", async () => {
  const button = place("button");
  button.element.focus();
  await holdKey("Enter", 3);
  expect(button.clicks).toBe(1);
  await holdKey("Enter", 0);
  expect(button.clicks).toBe(2);
});

it("押したボタンが、入力欄に選択を移しても、改行を入れない。押し直せば入れる", async () => {
  const button = place("button");
  const { element: field } = place("textarea");
  button.element.addEventListener("click", () => field.focus());
  button.element.focus();
  await holdKey("Enter", 3);
  expect(field.value).toBe("");
  await holdKey("Enter", 0);
  expect(field.value).toBe("\n");
});

it("前に改行した入力欄に選択が戻っても、改行を足さない(書いた後に「追加」で押し続けたとき)", async () => {
  const button = place("button");
  const { element: field } = place("textarea");
  button.element.addEventListener("click", () => field.focus());
  field.focus();
  await holdKey("Enter", 0);
  button.element.focus();
  await holdKey("Enter", 3);
  expect(field.value).toBe("\n");
});

it("押し続けている間に Shift に触れても、移った先の入力欄に改行を入れない", async () => {
  const button = place("button");
  const { element: field } = place("textarea");
  button.element.addEventListener("click", () => field.focus());
  button.element.focus();
  await holdKey("Enter", 3, {
    // 1度目の Enter の後に、Shift に触れたことにする
    beforeRepeats: () => userEvent.keyboard("{Shift}"),
  });
  expect(field.value).toBe("");
});

it("止めた繰り返しは、選んでいる所のキーの処理にも届けない(出てきたカテゴリの名前の欄を、確定してしまわないように)", async () => {
  const button = place("button");
  const { element: name } = place("input");
  button.element.addEventListener("click", () => name.focus());
  let keys = 0;
  name.addEventListener("keydown", () => keys++);
  button.element.focus();
  await holdKey("Enter", 3);
  expect(document.activeElement).toBe(name);
  expect(keys).toBe(0);
});

it("複数行の入力欄で押し続けたら、改行を続ける", async () => {
  const { element: field } = place("textarea");
  field.focus();
  await holdKey("Enter", 3);
  expect(field.value).toBe("\n".repeat(4));
});

it("書いている途中で、ほかの入力欄に選択が移ったら、改行を続けない", async () => {
  const { element: field } = place("textarea");
  const { element: other } = place("textarea");
  field.addEventListener("input", () => other.focus());
  field.focus();
  await holdKey("Enter", 3);
  expect(field.value).toBe("\n");
  expect(other.value).toBe("");
});

it.each(["Control", "Meta"] as const)(
  "%s+Enter を押し、Enter だけを押し続けても、改行を入れない(追加した後の書く欄)",
  async (modifier) => {
    const { element: field } = place("textarea");
    field.addEventListener("keydown", (e) => {
      if (e.ctrlKey || e.metaKey) e.preventDefault();
    });
    field.focus();
    await holdKey("Enter", 3, { modifier });
    expect(field.value).toBe("");
  },
);

it("ほかのキーは、押し続けたら続ける", async () => {
  const button = place("button");
  const { element: field } = place("textarea");
  button.element.addEventListener("keydown", () => field.focus(), { once: true });
  button.element.focus();
  field.value = "abc";
  await holdKey("Backspace", 2);
  expect(field.value).toBe("");
});

it("1行の入力欄では、押し続けても、送るのは1度だけ(違うパスフレーズを何度も送り、サインインを止められないように)", async () => {
  const { element: form } = place("form");
  const line = form.appendChild(document.createElement("input"));
  let submits = 0;
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    submits++;
  });
  line.focus();
  await holdKey("Enter", 3);
  expect(submits).toBe(1);
});

it("改行を続けている間に Shift に触れても、改行を続ける", async () => {
  const { element: field } = place("textarea");
  field.focus();
  await holdKey("Enter", 3, {
    beforeRepeats: () => userEvent.keyboard("{Shift}"),
  });
  expect(field.value).toBe("\n".repeat(4));
});

it("改行を続けている間に選択がほかへ移っても、同じ入力欄に戻れば、改行を続ける", async () => {
  const { element: field } = place("textarea");
  const { element: other } = place("input");
  field.focus();
  await holdKey("Enter", 3, {
    beforeRepeats: async () => {
      other.focus();
      field.focus();
    },
  });
  expect(field.value).toBe("\n".repeat(4));
});

it("改行を続けている間に Ctrl を押しても、追加しない", async () => {
  const { element: field } = place("textarea");
  let adds = 0;
  field.addEventListener("keydown", (e) => {
    if (e.ctrlKey) adds++;
  });
  field.focus();
  const repeat = { key: "Enter", repeat: true, ctrlKey: true, bubbles: true };
  await holdKey("Enter", 1);
  field.dispatchEvent(new KeyboardEvent("keydown", repeat));
  expect(adds).toBe(0);
});

it("前に改行した入力欄でも、ほかの窓で押し始めたまま戻ってきたときの繰り返しは、なかったことにする", async () => {
  const { element: field } = place("textarea");
  field.focus();
  await holdKey("Enter", 0);
  window.dispatchEvent(new FocusEvent("blur"));
  await holdKey("Enter", 3, { fromElsewhere: true });
  expect(field.value).toBe("\n");
});

it.each([
  ["変換中", { isComposing: true }],
  // Safari は、変換を終えるキーを、変換が終わった後に届ける
  ["変換を終えるキー", { keyCode: 229 }],
])("変換のためのキーは、止めない(%s)", (_, ofIme) => {
  const { element: field } = place("textarea");
  const repeat = { key: "Enter", repeat: true, bubbles: true, cancelable: true };
  const ime = new KeyboardEvent("keydown", { ...repeat, ...ofIme });
  field.dispatchEvent(ime);
  expect(ime.defaultPrevented).toBe(false);
  const plain = new KeyboardEvent("keydown", repeat);
  field.dispatchEvent(plain);
  expect(plain.defaultPrevented).toBe(true);
});

// 変換を終える Enter の key は、ブラウザ・OS によって Enter か Process
it.each(["Enter", "Process"])(
  "変換を終える Enter(%s)を押し続けても、改行を入れない(前に改行した欄でも)",
  async (key) => {
    const { element: field } = place("textarea");
    field.focus();
    await holdKey("Enter", 0);
    field.dispatchEvent(new KeyboardEvent("keydown", { key, keyCode: 229, bubbles: true }));
    await holdKey("Enter", 3, { fromElsewhere: true });
    expect(field.value).toBe("\n");
  },
);

it("見張りをやめたら、止めない", async () => {
  stop();
  const button = place("button");
  button.element.focus();
  await holdKey("Enter", 3);
  expect(button.clicks).toBe(4);
});
