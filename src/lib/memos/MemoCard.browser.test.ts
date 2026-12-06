import { describe, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { lengthLabel, MAX_BODY_LENGTH, type Memo } from "#shared/memo";
import MemoCard from "./MemoCard.svelte";
import { memos } from "./memos.svelte";

// メモの状態の変え方。端末の保存・送信は、memos の結合テストで確かめている
vi.mock("./memos.svelte", () => ({
  memos: { update: vi.fn(), remove: vi.fn(), removeNow: vi.fn() },
}));

const ID = "00000000-0000-4000-8000-000000000001";
// 折りたたむのは、10行を超えたとき
const lines = (count: number) => Array.from({ length: count }, (_, i) => `${i + 1}行目`).join("\n");
const TEN_LINES = lines(10);
const ELEVEN_LINES = lines(11);

const input = page.getByRole("textbox", { name: "メモ" });

function textarea(): HTMLTextAreaElement {
  return input.element() as HTMLTextAreaElement;
}

// 入力欄から離れる
function leave() {
  textarea().blur();
}

// 画面を閉じる
function closePage() {
  window.dispatchEvent(new PageTransitionEvent("pagehide"));
}

// body のメモのカードを出す。本物の memos と同じく、編集したら新しい本文をカードに渡し直す。
// 返す changeTo は、ほかの端末やタブで本文が変わったときの代わり
async function shown(body: string) {
  let memo: Memo = { id: ID, body, createdAt: 1, updatedAt: 1 };
  const { rerender } = await render(MemoCard, { memo });
  const changeTo = (next: string) => {
    memo = { ...memo, body: next };
    return rerender({ memo });
  };
  vi.mocked(memos.update).mockImplementation((_, patch) => void changeTo(patch.body ?? memo.body));
  return { changeTo };
}

describe("書く", () => {
  it("入力したら、そのメモの本文として保存する", async () => {
    await shown("本文");
    await userEvent.fill(input, "新しい本文");
    expect(memos.update).toHaveBeenLastCalledWith(ID, { body: "新しい本文" });
  });
});

describe("空にしたとき", () => {
  it("空(空白・改行だけ)にして入力欄から離れたら、取り消しを出さずに消す", async () => {
    await shown("本文");
    await userEvent.fill(input, " \n ");
    leave();
    expect(memos.removeNow).toHaveBeenCalledExactlyOnceWith(ID);
  });

  it("入力中は消さない(全部消して書き直す途中で、カードが消えないように)", async () => {
    await shown("本文");
    await userEvent.fill(input, " \n ");
    expect(memos.removeNow).not.toHaveBeenCalled();
  });

  it("入力欄から離れずに画面を閉じても、消す", async () => {
    await shown("本文");
    await userEvent.fill(input, " \n ");
    closePage();
    expect(memos.removeNow).toHaveBeenCalledExactlyOnceWith(ID);
  });

  it("選んでいないカードは、空でも、画面を閉じたときに消さない(離れたときと同じく、書いていたカードだけを片付ける)", async () => {
    await shown(" ");
    closePage();
    expect(memos.removeNow).not.toHaveBeenCalled();
  });

  it("空でなければ、離れても消さない", async () => {
    await shown("本文");
    await userEvent.click(input);
    leave();
    expect(memos.removeNow).not.toHaveBeenCalled();
  });
});

describe("削除のボタン", () => {
  it("押したら、取り消せる形で消す", async () => {
    await shown("本文");
    await userEvent.click(page.getByRole("button", { name: "削除" }));
    expect(memos.remove).toHaveBeenCalledExactlyOnceWith(ID);
  });
});

describe("長すぎるとき", () => {
  it("送れないことを、文字数を添えて伝える", async () => {
    const body = "あ".repeat(MAX_BODY_LENGTH + 1);
    await shown(body);
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent(`長すぎるため送れません(${lengthLabel(body)})。短くすると送られます`);
  });

  it("上限ちょうどなら、何も出さない", async () => {
    await shown("あ".repeat(MAX_BODY_LENGTH));
    await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  });
});

describe("折りたたみ", () => {
  const showAll = page.getByRole("button", { name: "すべて表示" });
  const fold = page.getByRole("button", { name: "たたむ" });

  it("10行を超えたら、たたんで出す(高さを止め、下の端を薄くし、「すべて表示」を出す)", async () => {
    await shown(ELEVEN_LINES);
    await expect.element(showAll).toHaveAttribute("aria-expanded", "false");
    expect(textarea().style.maxHeight).not.toBe("");
    expect(textarea()).toHaveClass("mask-b-from-70%");
  });

  it("10行までなら、たたまない", async () => {
    await shown(TEN_LINES);
    await expect.element(showAll).not.toBeInTheDocument();
    expect(textarea().style.maxHeight).toBe("");
  });

  it("「すべて表示」で全文を出し、「たたむ」でたたむ", async () => {
    await shown(ELEVEN_LINES);
    await userEvent.click(showAll);
    await expect.element(fold).toHaveAttribute("aria-expanded", "true");
    expect(textarea().style.maxHeight).toBe("");
    expect(textarea()).not.toHaveClass("mask-b-from-70%");
    await userEvent.click(fold);
    await expect.element(showAll).toBeInTheDocument();
  });

  it("たたんだら、カードの上の端が画面の外に出たときは、カードの頭まで戻す", async () => {
    await shown(ELEVEN_LINES);
    // 画面を下に送れるよう、カードの後ろに余白を足す
    const spacer = document.body.appendChild(document.createElement("div"));
    spacer.style.height = "3000px";
    onTestFinished(() => spacer.remove());
    await userEvent.click(showAll);
    const card = page.getByRole("article").element();
    scrollBy(0, card.getBoundingClientRect().top + 100);
    expect(card.getBoundingClientRect().top).toBeLessThan(0);
    // 押す前に画面を動かさないよう、要素を直接押す(userEvent は、押す前に要素が見える所まで画面を動かす)
    (fold.element() as HTMLElement).click();
    await expect.poll(() => card.getBoundingClientRect().top).toBe(0);
  });

  it("入力欄を選んだら、全文を出す(続きが隠れたまま書かないように)", async () => {
    await shown(ELEVEN_LINES);
    await userEvent.click(input);
    await expect.element(fold).toBeInTheDocument();
  });

  it("ほかの端末やタブで本文が変わったら、たたむかを確かめ直す", async () => {
    const { changeTo } = await shown(TEN_LINES);
    await changeTo(ELEVEN_LINES);
    await expect.element(showAll).toBeInTheDocument();
    await changeTo(TEN_LINES);
    await expect.element(showAll).not.toBeInTheDocument();
  });
});
