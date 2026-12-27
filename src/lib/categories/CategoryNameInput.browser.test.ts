import { expect, it, vi } from "vitest";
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

it.each([
  ["触らずに Enter", "{Enter}", true],
  ["触らずに Tab", "{Tab}", false],
  ["空白を足しただけで Enter", "{End} {Enter}", true],
])(
  "%s なら、書いている間にほかの端末で名前が変わっていても、やめたことにする(初めの名前に戻さないように)",
  async (_, keys, byKey) => {
    const onfinish = vi.fn();
    const { rerender } = await render(CategoryNameInput, { initial: "買い物", onfinish });
    await rerender({ initial: "食べ物" });
    await userEvent.keyboard(keys);
    expect(onfinish).toHaveBeenCalledExactlyOnceWith(null, byKey);
  },
);

it("書いている間にほかの端末で名前が変わっていても、書き換えたなら、書いた名前を渡す", async () => {
  const onfinish = vi.fn();
  const { rerender } = await render(CategoryNameInput, { initial: "買い物", onfinish });
  await rerender({ initial: "食べ物" });
  await userEvent.keyboard("日用品{Enter}");
  expect(onfinish).toHaveBeenCalledExactlyOnceWith("日用品", true);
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
