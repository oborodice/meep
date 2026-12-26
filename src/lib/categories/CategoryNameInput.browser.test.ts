import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { MAX_CATEGORY_NAME_LENGTH } from "#shared/category";
import { pressKeyWhileComposing } from "../../test/ime";
import CategoryNameInput from "./CategoryNameInput.svelte";

const nameInput = page.getByRole("textbox", { name: "カテゴリの名前" });

async function show(initial?: string) {
  const onfinish = vi.fn();
  await render(CategoryNameInput, { initial, onfinish });
  return onfinish;
}

function input(): HTMLInputElement {
  return nameInput.element() as HTMLInputElement;
}

it("出したらすぐ書けるよう、入力欄を選ぶ", async () => {
  await show();
  await expect.element(nameInput).toHaveFocus();
  await expect.element(nameInput).toHaveValue("");
});

it("初めの名前を入れて、全部選んでおく(打てば置き換わるように)", async () => {
  await show("買い物");
  await expect.element(nameInput).toHaveValue("買い物");
  expect([input().selectionStart, input().selectionEnd]).toEqual([0, 3]);
  await userEvent.keyboard("食べ物{Enter}");
  await expect.element(nameInput).toHaveValue("食べ物");
});

it("Enter で、書いた名前を渡して終える", async () => {
  const onfinish = await show();
  await userEvent.keyboard("買い物{Enter}");
  expect(onfinish).toHaveBeenCalledExactlyOnceWith("買い物", true);
});

it("Esc でやめる(名前は渡さない)", async () => {
  const onfinish = await show("買い物");
  await userEvent.keyboard("食べ物{Escape}");
  expect(onfinish).toHaveBeenCalledExactlyOnceWith(null, true);
});

it("外を押して離れたときも、書いた名前で終える(打った名前が消えないように)", async () => {
  const onfinish = await show();
  await userEvent.keyboard("買い物");
  await userEvent.click(document.body);
  expect(onfinish).toHaveBeenCalledExactlyOnceWith("買い物", false);
});

it.each([
  ["ほかのアプリに移った", () => vi.spyOn(document, "hasFocus").mockReturnValue(false)],
  [
    "ほかのタブに移った",
    () => vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden"),
  ],
])(
  "%sために離れたときは、終えずに書いた名前を残し、戻ってからページの中で離れたら終える",
  async (_, leaveWindow) => {
    const onfinish = await show();
    await userEvent.keyboard("買い物");
    const spy = leaveWindow();
    input().blur();
    expect(onfinish).not.toHaveBeenCalled();
    spy.mockRestore();
    // 戻ると、ブラウザがこの入力欄を選び直す
    input().focus();
    await expect.element(nameInput).toHaveValue("買い物");
    await userEvent.click(document.body);
    expect(onfinish).toHaveBeenCalledExactlyOnceWith("買い物", false);
  },
);

it.each([
  ["Enter", "{Enter}"],
  ["Esc", "{Escape}"],
])("%s で終えた後に離れても、もう一度は終えない", async (_, key) => {
  const onfinish = await show();
  await userEvent.keyboard(`買い物${key}`);
  await userEvent.click(document.body);
  expect(onfinish).toHaveBeenCalledOnce();
});

it.each([
  ["空", ""],
  ["空白だけ", "   "],
])("名前が%sなら、Enter でも離れても、やめたことにする", async (_, name) => {
  const onfinish = await show("買い物");
  await nameInput.fill(name);
  await userEvent.keyboard("{Enter}");
  expect(onfinish).toHaveBeenCalledExactlyOnceWith(null, true);
});

it("名前が空のまま離れても、やめたことにする", async () => {
  const onfinish = await show();
  await userEvent.click(document.body);
  expect(onfinish).toHaveBeenCalledExactlyOnceWith(null, false);
});

it(`名前は ${MAX_CATEGORY_NAME_LENGTH} 文字より先は打てない`, async () => {
  await show();
  await expect.element(nameInput).toHaveAttribute("maxlength", String(MAX_CATEGORY_NAME_LENGTH));
  await userEvent.keyboard("あ".repeat(MAX_CATEGORY_NAME_LENGTH + 5));
  await expect.element(nameInput).toHaveValue("あ".repeat(MAX_CATEGORY_NAME_LENGTH));
});

describe("名前の長さの上限の知らせ", () => {
  const LIMIT = `名前は${MAX_CATEGORY_NAME_LENGTH}文字までです。`;
  const notice = page.getByRole("status");

  it("上限の1文字手前から出し、入力欄の説明にする。短くしたら消す", async () => {
    await show();
    await nameInput.fill("あ".repeat(MAX_CATEGORY_NAME_LENGTH - 2));
    await expect.element(notice).toBeEmptyDOMElement();
    await expect.element(nameInput).not.toHaveAttribute("aria-describedby");
    await userEvent.keyboard("あ");
    await expect.element(notice).toHaveTextContent(LIMIT);
    await expect.element(nameInput).toHaveAccessibleDescription(LIMIT);
    await userEvent.keyboard("{Backspace}");
    await expect.element(notice).toBeEmptyDOMElement();
    await expect.element(nameInput).not.toHaveAttribute("aria-describedby");
  });

  // 貼り付けと同じく、まとめて入れる
  it.each([
    ["長い名前", "あ".repeat(MAX_CATEGORY_NAME_LENGTH + 10), MAX_CATEGORY_NAME_LENGTH],
    [
      "終わりの絵文字(2文字と数える)だけが入りきらない名前",
      `${"あ".repeat(MAX_CATEGORY_NAME_LENGTH - 1)}🎉`,
      MAX_CATEGORY_NAME_LENGTH - 1,
    ],
  ])("%sを貼り付けて切れたときも出す", async (_, pasted, kept) => {
    await show();
    document.execCommand("insertText", false, pasted);
    await expect.element(nameInput).toHaveValue("あ".repeat(kept));
    await expect.element(notice).toHaveTextContent(LIMIT);
  });
});

it("変換中の Enter(変換の確定)では、終えない", async () => {
  const onfinish = await show();
  await pressKeyWhileComposing("かいもの", "Enter");
  expect(onfinish).not.toHaveBeenCalled();
});

it("変換中の Esc(変換の取り消し)では、やめない(書いた名前が消えないように)", async () => {
  const onfinish = await show();
  await pressKeyWhileComposing("かいもの", "Escape");
  expect(onfinish).not.toHaveBeenCalled();
  await expect.element(nameInput).toHaveFocus();
});

// Safari は変換を終えてから、その Enter の keydown を出す(Chromium では起こせないため、そのキーだけを送る)
it("変換を確定する Enter が変換の後に来ても(isComposing が false で keyCode が 229)、終えない", async () => {
  const onfinish = await show();
  await userEvent.keyboard("かいもの");
  input().dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", keyCode: 229, bubbles: true }),
  );
  expect(onfinish).not.toHaveBeenCalled();
});
