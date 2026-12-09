import { describe, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { lengthLabel, MAX_BODY_LENGTH, type Memo } from "#shared/memo";
import { memo as makeMemo, memoImage } from "#shared/test/memo";
import { lines } from "../../../test/lines";
import MemoCard from "./MemoCard.svelte";
import { memos } from "../memos.svelte";
import { syncStatus } from "../../sync/sync-status.svelte";

// メモの状態の変え方。端末の保存・送信は、memos の結合テストで確かめている
vi.mock("../memos.svelte", () => ({
  memos: { update: vi.fn(), moveToTrash: vi.fn(), deleteForever: vi.fn() },
}));

// 画像の読み方。カードのサムネイルは CardThumbnails のテストで確かめているため、ここではまだないことにする(端末の保存・サーバーに触らないように)
vi.mock("../../images/load", () => ({ loadImage: vi.fn(async () => undefined) }));

// 送れるのを待っているか。いつ待っているとするかは、sync-status の結合テストで確かめている
vi.mock("../../sync/sync-status.svelte", () => ({
  syncStatus: { isWaiting: vi.fn(() => false) },
}));

const ID = "00000000-0000-4000-8000-000000000001";
// 折りたたむのは、10行を超えたとき
const TEN_LINES = lines(10);
const ELEVEN_LINES = lines(11);

const input = page.getByRole("textbox", { name: "メモ" });
const deleteButton = page.getByRole("button", { name: "削除" });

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
async function shown(body: string, overrides: Partial<Memo> = {}) {
  let memo: Memo = makeMemo(ID, body, overrides);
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
  it("空(空白・改行だけ)にして入力欄から離れたら、ゴミ箱に入れずに完全に削除する", async () => {
    await shown("本文");
    await userEvent.fill(input, " \n ");
    leave();
    expect(memos.deleteForever).toHaveBeenCalledExactlyOnceWith(ID);
  });

  it("入力中は消さない(全部消して書き直す途中で、カードが消えないように)", async () => {
    await shown("本文");
    await userEvent.fill(input, " \n ");
    expect(memos.deleteForever).not.toHaveBeenCalled();
  });

  it("入力欄から離れずに画面を閉じても、消す", async () => {
    await shown("本文");
    await userEvent.fill(input, " \n ");
    closePage();
    expect(memos.deleteForever).toHaveBeenCalledExactlyOnceWith(ID);
  });

  it("選んでいないカードは、空でも、画面を閉じたときに消さない(離れたときと同じく、書いていたカードだけを片付ける)", async () => {
    await shown(" ");
    closePage();
    expect(memos.deleteForever).not.toHaveBeenCalled();
  });

  it("画像があれば、本文を空にして離れても、閉じても消さない(画像だけのメモ)", async () => {
    await shown("本文", { images: [memoImage("i")] });
    await userEvent.fill(input, " \n ");
    leave();
    closePage();
    expect(memos.deleteForever).not.toHaveBeenCalled();
  });

  it("空でなければ、離れても消さない", async () => {
    await shown("本文");
    await userEvent.click(input);
    leave();
    expect(memos.deleteForever).not.toHaveBeenCalled();
  });
});

it("画像があれば、付いている画像を出す(出し方は CardThumbnails のテスト)", async () => {
  await shown("本文", { images: [memoImage("i1"), memoImage("i2")] });
  await expect
    .poll(() => page.getByRole("list", { name: "付いている画像" }).getByRole("listitem").all())
    .toHaveLength(2);
});

describe("削除のボタン", () => {
  it("押したら、ゴミ箱に入れる", async () => {
    await shown("本文");
    await userEvent.click(deleteButton);
    expect(memos.moveToTrash).toHaveBeenCalledExactlyOnceWith(ID);
  });
});

describe("送れるのを待っている印", () => {
  // 印の中身(読み上げの名前等)は、WaitingMark のテストで確かめている
  const mark = page.getByRole("img", { name: "まだ送っていません" });

  it("送れるのを待っているメモに付ける(どれが届いていないか分かるように)", async () => {
    vi.mocked(syncStatus.isWaiting).mockImplementation((id) => id === ID);
    // 次のテストに持ち越さないよう、初めの答え(待っていない)に戻す
    onTestFinished(() => {
      vi.mocked(syncStatus.isWaiting).mockReset();
    });
    await shown("本文");
    await expect.element(mark).toBeVisible();
  });

  it("待っていないメモには付けない", async () => {
    await shown("本文");
    await expect.element(mark).not.toBeInTheDocument();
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

describe("「リンクを開く」の吹き出し", () => {
  const LINK = "https://example.com";
  const WITH_LINK = `見て ${LINK} です`;
  // URL の中のどこか
  const IN_URL = 10;
  const bubble = page.getByRole("link", { name: `リンクを開く: ${LINK}` });

  // 入力欄を選び、カーソルを at に置く
  async function cursorAt(at: number) {
    await userEvent.click(input);
    textarea().setSelectionRange(at, at);
  }

  // 吹き出しを押しても、リンクを開かないようにする(テストの中で新しいタブを開かないように)
  function keepLinksClosed() {
    const stop = (e: Event) => e.preventDefault();
    document.addEventListener("click", stop, true);
    onTestFinished(() => document.removeEventListener("click", stop, true));
  }

  it("カーソルが URL の上にあれば出し、外れたら消す", async () => {
    await shown(WITH_LINK);
    await cursorAt(IN_URL);
    await expect.element(bubble).toBeVisible();
    textarea().setSelectionRange(0, 0);
    await expect.element(bubble).not.toBeInTheDocument();
  });

  it("新しいタブで、開いた先から元のページを触れない形で開く", async () => {
    await shown(WITH_LINK);
    await cursorAt(IN_URL);
    await expect.element(bubble).toHaveAttribute("href", LINK);
    await expect.element(bubble).toHaveAttribute("target", "_blank");
    await expect.element(bubble).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("押しても、入力欄を選んだままにする(押した瞬間に入力欄から離れて、吹き出しが消えないように)", async () => {
    keepLinksClosed();
    await shown(WITH_LINK);
    await cursorAt(IN_URL);
    await userEvent.click(bubble);
    await expect.element(input).toHaveFocus();
    await expect.element(bubble).toBeVisible();
  });

  it("Tab で入力欄から吹き出しへ移っても消えず、Shift+Tab で入力欄へ戻っても消えない", async () => {
    await shown(WITH_LINK);
    await cursorAt(IN_URL);
    await userEvent.tab();
    await expect.element(bubble).toHaveFocus();
    await userEvent.tab({ shift: true });
    await expect.element(input).toHaveFocus();
    await expect.element(bubble).toBeVisible();
  });

  it("カーソルを URL の上に置いたまま、ほかへ移ってから入力欄に戻ったら、また出す(カーソルは動いていないため、選んだときに確かめる)", async () => {
    await shown(WITH_LINK);
    await cursorAt(IN_URL);
    // 吹き出し、削除のボタンへと移る。吹き出しから離れたので、吹き出しは消える
    await userEvent.tab();
    await userEvent.tab();
    await expect.element(deleteButton).toHaveFocus();
    await expect.element(bubble).not.toBeInTheDocument();
    // 吹き出しがないため、1つ戻ると入力欄
    await userEvent.tab({ shift: true });
    await expect.element(input).toHaveFocus();
    await expect.element(bubble).toBeVisible();
  });

  it.each([
    ["入力欄", () => {}],
    ["吹き出し", () => userEvent.tab()],
  ])("%s から、ほかの所へ移ったら消す", async (_, moveToBubble) => {
    await shown(WITH_LINK);
    await cursorAt(IN_URL);
    await moveToBubble();
    await userEvent.click(deleteButton);
    await expect.element(bubble).not.toBeInTheDocument();
  });
});
