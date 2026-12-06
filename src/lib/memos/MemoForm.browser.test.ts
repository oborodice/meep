import { beforeEach, describe, expect, it, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { lengthLabel, MAX_BODY_LENGTH } from "#shared/memo";
import MemoForm from "./MemoForm.svelte";
import { memos } from "./memos.svelte";

// 書いたメモの行き先。端末の保存・送信は、memos の結合テストで確かめている
vi.mock("./memos.svelte", () => ({ memos: { add: vi.fn() } }));

const input = page.getByRole("textbox", { name: "メモを入力" });
const addButton = page.getByRole("button", { name: "追加" });

function textarea(): HTMLTextAreaElement {
  return input.element() as HTMLTextAreaElement;
}

// modifier(Control・Meta)を押したまま、Enter を押す
function pressEnterWith(modifier: string) {
  return userEvent.keyboard(`{${modifier}>}{Enter}{/${modifier}}`);
}

// Chromium の操作の窓口(CDP)のうち、使う分。窓口の型は @vitest/browser-playwright の型を読み込むと付くが、
// 読み込むと Node.js の型まで src/ に入り、src/ で Node.js を使っても型チェックで止まらなくなるため、ここに書く
type ChromiumSession = { send(method: string, params: Record<string, unknown>): Promise<unknown> };

// マウスが主の端末(PC)か。開いたときに入力欄を選ぶかが変わる
function pointerIsFine(fine: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(pointer: fine)" && fine,
  }));
}

beforeEach(() => {
  pointerIsFine(true);
});

describe("追加する", () => {
  it("「追加」を押すと追加し、入力欄を空にして、入力欄に戻す(続けて書けるように)", async () => {
    await render(MemoForm);
    await userEvent.fill(input, "本文");
    await userEvent.click(addButton);
    expect(memos.add).toHaveBeenCalledExactlyOnceWith("本文");
    await expect.element(input).toHaveValue("");
    await expect.element(input).toHaveFocus();
  });

  it.each(["Control", "Meta"])("%s+Enter で追加する(Mac は Cmd+Enter)", async (modifier) => {
    await render(MemoForm);
    await userEvent.fill(input, "本文");
    await pressEnterWith(modifier);
    expect(memos.add).toHaveBeenCalledExactlyOnceWith("本文");
  });

  it("Enter だけなら、改行し、追加しない", async () => {
    await render(MemoForm);
    await userEvent.fill(input, "一行目");
    await userEvent.keyboard("{Enter}");
    expect(memos.add).not.toHaveBeenCalled();
    await expect.element(input).toHaveValue("一行目\n");
  });

  it("変換中の Ctrl+Enter では、追加しない(変換を確定するつもりのキーで、追加してしまわないように)", async () => {
    await render(MemoForm);
    await userEvent.fill(input, "本文");
    // 本物の変換(IME)を起こし、変換中のまま Ctrl+Enter を押す。Chromium の操作の窓口(CDP)を使う
    const session = cdp() as unknown as ChromiumSession;
    await session.send("Input.imeSetComposition", {
      text: "へんかん",
      selectionStart: 4,
      selectionEnd: 4,
    });
    await session.send("Input.dispatchKeyEvent", {
      type: "rawKeyDown",
      key: "Enter",
      code: "Enter",
      windowsVirtualKeyCode: 13,
      modifiers: 2, // Ctrl
    });
    expect(memos.add).not.toHaveBeenCalled();
  });

  it("追加したら、入力欄の高さを元に戻す", async () => {
    await render(MemoForm);
    const empty = textarea().offsetHeight;
    await userEvent.fill(input, "1\n2\n3\n4\n5");
    expect(textarea().offsetHeight).toBeGreaterThan(empty);
    await userEvent.click(addButton);
    await expect.poll(() => textarea().offsetHeight).toBe(empty);
  });
});

describe("追加しないとき", () => {
  it("空(空白・改行だけ)なら、ボタンを押せず、Ctrl+Enter でも追加しない", async () => {
    await render(MemoForm);
    await userEvent.fill(input, " \n ");
    await expect.element(addButton).toBeDisabled();
    await pressEnterWith("Control");
    expect(memos.add).not.toHaveBeenCalled();
  });

  it("長すぎるなら、文字数を添えて注意を出し、ボタンを押せず、Ctrl+Enter でも追加しない", async () => {
    await render(MemoForm);
    const body = "あ".repeat(MAX_BODY_LENGTH + 1);
    await userEvent.fill(input, body);
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent(`長すぎます(${lengthLabel(body)})。短くしてください`);
    await expect.element(addButton).toBeDisabled();
    await pressEnterWith("Control");
    expect(memos.add).not.toHaveBeenCalled();
  });

  it("上限ちょうどなら、注意を出さず、追加できる", async () => {
    await render(MemoForm);
    await userEvent.fill(input, "あ".repeat(MAX_BODY_LENGTH));
    await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
    await expect.element(addButton).toBeEnabled();
  });
});

describe("開いたとき", () => {
  it("マウスが主の端末(PC)では、入力欄を選んでおく(すぐ書けるように)", async () => {
    await render(MemoForm);
    await expect.element(input).toHaveFocus();
  });

  it("スマホでは、入力欄を選ばない(開くたびにキーボードが出ないように)", async () => {
    pointerIsFine(false);
    await render(MemoForm);
    await expect.element(input).not.toHaveFocus();
  });
});
