import { expect, it, onTestFinished } from "vitest";
import { focusStandIn } from "../../../test/stand-in";
import { replaceText } from "./replace-text";

function field(value: string, start: number, end = start): HTMLTextAreaElement {
  const textarea = document.body.appendChild(document.createElement("textarea"));
  onTestFinished(() => {
    focusStandIn();
    textarea.remove();
  });
  textarea.value = value;
  textarea.focus();
  textarea.setSelectionRange(start, end, "backward");
  return textarea;
}

// 本文に、カーソルのある所を | で書き入れる(範囲なら、両端に)
function marked({ value, selectionStart, selectionEnd }: HTMLTextAreaElement): string {
  const [before, inside, after] = [
    value.slice(0, selectionStart),
    value.slice(selectionStart, selectionEnd),
    value.slice(selectionEnd),
  ];
  return inside === "" ? `${before}|${after}` : `${before}|${inside}|${after}`;
}

it.each([
  ["続きが書き足されたら、元の所のまま", "牛乳", 2, "牛乳と卵", "牛乳|と卵"],
  [
    "前に書き足されたら、後ろの文字の手前のまま",
    "牛乳と卵",
    2,
    "パン、牛乳と卵",
    "パン、牛乳|と卵",
  ],
  ["同じ文字が続く所が短くなっても、範囲を選ばない", "ああ", 1, "あ", "あ|"],
  ["前も後ろも変わったら、頭から同じ数の所", "牛乳と卵", 2, "豆乳とパン", "豆乳|とパン"],
  ["前も後ろも変わり、そこが絵文字の途中なら、その後ろ", "牛乳と卵", 2, "豆😀パン", "豆😀|パン"],
  ["前も後ろも変わり、そこまで長くなければ、終わり", "牛乳と卵", 3, "パン", "パン|"],
  ["古い Mac の改行があっても、元の所のまま", "a\nb\nc", 2, "0\ra\rb\rc", "0\na\n|b\nc"],
  ["Windows の改行があっても、元の所のまま", "a\nb\nc", 4, "a\r\nb\r\nc\r\nd", "a\nb\n|c\nd"],
  ["カーソルより前まで短くなったら、終わり", "牛乳と卵", 4, "牛乳", "牛乳|"],
  ["空になったら、頭", "牛乳と卵", 2, "", "|"],
])("%s", (_, before, at, next, expected) => {
  const textarea = field(before, at);
  replaceText(textarea, next);
  expect(marked(textarea)).toBe(expected);
});

it("選んでいる範囲は、選んだ向きも残す", () => {
  const textarea = field("牛乳と卵", 0, 2);
  replaceText(textarea, "牛乳と卵とパン");
  expect(marked(textarea)).toBe("|牛乳|と卵とパン");
  expect(textarea.selectionDirection).toBe("backward");
});

it("選んでいる範囲の前に書き足されたら、足されたものは選ばない(次に打つ文字で消さないように)", () => {
  const textarea = field("牛乳と卵", 0, 2);
  replaceText(textarea, "パン、牛乳と卵");
  expect(marked(textarea)).toBe("パン、|牛乳|と卵");
});

it("選んでいる範囲と同じ文字が書き足されても、範囲を残す", () => {
  const textarea = field("卵\n", 0, 2);
  replaceText(textarea, "卵\n卵\n");
  expect(marked(textarea)).toBe("卵\n|卵\n|");
});

it("Windows の改行だけが違う本文では、カーソルを動かさない", () => {
  const textarea = field("a\nb\nc", 3);
  replaceText(textarea, "a\r\nb\r\nc");
  expect(marked(textarea)).toBe("a\nb|\nc");
});

it("選んでいない欄は、本文だけを替え、カーソルは置かない(終わりに移るまま)", () => {
  const textarea = field("牛乳", 0);
  const other = focusStandIn();
  replaceText(textarea, "牛乳と卵");
  expect(marked(textarea)).toBe("牛乳と卵|");
  expect(document.activeElement).toBe(other);
});
