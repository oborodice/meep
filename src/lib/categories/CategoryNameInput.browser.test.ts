import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { MAX_CATEGORY_NAME_LENGTH } from "#shared/category";
import { pressKeyWhileComposing } from "../../test/ime";
import { allowFocusLoss } from "../../test/focus-guard";
import { nextFrame } from "../../test/frame";
import { WIDE, setViewport } from "../../test/viewport";
import { spokenLengthLabel } from "../ui/length-label";
import CategoryNameInput from "./CategoryNameInput.svelte";

// 名前を変えるときは、後ろに「…」(変えるカテゴリの名前)が付くため、初めの文字で探す
const nameInput = page.getByRole("textbox", { name: /^カテゴリの名前/ });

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

it("読み上げの名前に、変えるカテゴリの、開いたときの名前を入れる(足すときは入れない)", async () => {
  const { rerender } = await render(CategoryNameInput, { initial: "買い物", onfinish: vi.fn() });
  await userEvent.keyboard("食べ物");
  // 書いている間に、ほかの端末で名前が変わった
  await rerender({ initial: "日用品" });
  await expect.element(nameInput).toHaveAccessibleName("カテゴリの名前「買い物」");
  await show();
  await expect.element(nameInput.nth(1)).toHaveAccessibleName("カテゴリの名前");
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

it("隠れているかを調べられない古い Safari(17.4 より前)でも、広い画面に変わった後に、外を押して離れたら終える", async () => {
  const onfinish = await show();
  Object.defineProperty(input(), "checkVisibility", { value: undefined });
  await userEvent.keyboard("買い物");
  await setViewport(WIDE);
  await userEvent.click(document.body);
  expect(onfinish).toHaveBeenCalledExactlyOnceWith("買い物", false);
});

describe("広い画面から狭い画面になって、選択が外れたとき", () => {
  // 境目をまたぐ知らせを、好きなときに届けられるようにする(本物は、選択が外れるのと、どちらが先とも決まらないため)
  async function showOnWide() {
    const wide = Object.assign(new EventTarget(), { matches: true });
    vi.spyOn(window, "matchMedia").mockReturnValue(wide as unknown as MediaQueryList);
    const onfinish = await show();
    await userEvent.keyboard("買い物");
    // 隠れると選択が落ちる(代わりに選ぶのは、AppShell の仕事)
    allowFocusLoss();
    return { wide, onfinish };
  }
  async function hideAndLeave() {
    input().style.visibility = "hidden";
    await expect.poll(() => document.activeElement).toBe(document.body);
  }

  it("境目をまたいだ知らせより先に欄が隠れても、終えずに残す", async () => {
    const { wide, onfinish } = await showOnWide();
    wide.matches = false;
    await hideAndLeave();
    expect(onfinish).not.toHaveBeenCalled();
  });

  it("欄が隠れるのが、知らせの次の描画の後でも、終えずに残す", async () => {
    const { wide, onfinish } = await showOnWide();
    const field = input();
    wide.matches = false;
    wide.dispatchEvent(new Event("change"));
    await new Promise(requestAnimationFrame);
    vi.spyOn(field, "checkVisibility").mockReturnValue(false);
    await nextFrame();
    field.blur();
    expect(onfinish).not.toHaveBeenCalled();
  });

  it("境目をまたいでも、隠れていない間に離れたら、終える", async () => {
    const { wide, onfinish } = await showOnWide();
    wide.matches = false;
    input().blur();
    expect(onfinish).toHaveBeenCalledExactlyOnceWith("買い物", false);
  });

  it("欄が隠れ、選択が外れるのが知らせよりだいぶ後でも、終えずに残す", async () => {
    const { wide, onfinish } = await showOnWide();
    // 選択が外れるのが遅れるよう、隠れているかの答えだけを、先に変える
    const field = input();
    vi.spyOn(field, "checkVisibility").mockReturnValue(false);
    wide.matches = false;
    wide.dispatchEvent(new Event("change"));
    await nextFrame();
    await nextFrame();
    field.blur();
    expect(onfinish).not.toHaveBeenCalled();
  });
});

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

describe("名前が長すぎるとき(知らせの文の細かい所は TooLongAlert のテスト)", () => {
  const LONGEST = "あ".repeat(MAX_CATEGORY_NAME_LENGTH);
  const TOO_LONG = `${LONGEST}いうえ`;
  const alert = page.getByRole("alert");

  it("切らずに残し、誤りの印を付け、知らせを出して入力欄の説明にする。上限まで短くしたら消す", async () => {
    await show();
    await nameInput.fill(TOO_LONG);
    await expect.element(nameInput).toHaveValue(TOO_LONG);
    await expect.element(alert).toHaveTextContent("名前が長すぎます");
    await expect.element(nameInput).toHaveAttribute("aria-invalid", "true");
    await expect
      .element(nameInput)
      .toHaveAccessibleDescription(
        `名前が長すぎます （${spokenLengthLabel(TOO_LONG, MAX_CATEGORY_NAME_LENGTH)}）。`,
      );
    await userEvent.keyboard("{Backspace}{Backspace}{Backspace}");
    await expect.element(nameInput).toHaveValue(LONGEST);
    await expect.element(alert).toBeEmptyDOMElement();
    await expect.element(nameInput).toHaveAttribute("aria-invalid", "false");
    await expect.element(nameInput).not.toHaveAttribute("aria-describedby");
  });

  it("Enter でも、外を押して離れても終えず、書いた名前を残す。短くしてから離れたら、その名前で終える", async () => {
    const onfinish = await show("買い物");
    await nameInput.fill(TOO_LONG);
    await userEvent.keyboard("{Enter}");
    await userEvent.click(document.body);
    expect(onfinish).not.toHaveBeenCalled();
    await expect.element(nameInput).toHaveValue(TOO_LONG);
    await nameInput.fill(LONGEST);
    await userEvent.click(document.body);
    expect(onfinish).toHaveBeenCalledExactlyOnceWith(LONGEST, false);
  });

  it("Esc ではやめる", async () => {
    const onfinish = await show("買い物");
    await nameInput.fill(TOO_LONG);
    await userEvent.keyboard("{Escape}");
    expect(onfinish).toHaveBeenCalledExactlyOnceWith(null, true);
  });

  it("前後の空白は、保存するときに取り除くため、長さに数えない", async () => {
    const onfinish = await show();
    await nameInput.fill(` ${LONGEST} `);
    await expect.element(alert).toBeEmptyDOMElement();
    await expect.element(nameInput).toHaveAttribute("aria-invalid", "false");
    await userEvent.keyboard("{Enter}");
    expect(onfinish).toHaveBeenCalledExactlyOnceWith(` ${LONGEST} `, true);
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
