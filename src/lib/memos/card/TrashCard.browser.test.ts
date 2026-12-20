import { describe, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { hasSelectedFrame, isErrorColor, lineColor } from "../../../test/color";
import type { Memo } from "#shared/memo";
import { memo, memoImage } from "#shared/test/memo";
import { lines } from "../../../test/lines";
import TrashCard from "./TrashCard.svelte";
import { loadImage } from "../../images/load";
import { memos } from "../memos.svelte";
import { syncStatus } from "../../sync/sync-status.svelte";
import { focusNeighbor, rememberNeighbor } from "../trash-focus";
import { tooltipText } from "../../../test/tooltip";
import { expectAnnounced } from "../../../test/announced";
import Announcer from "../../ui/Announcer.svelte";

// メモの状態の変え方。端末の保存・送信は、memos の結合テストで確かめている
vi.mock("../memos.svelte", () => ({
  memos: { update: vi.fn(), restore: vi.fn(), deleteForever: vi.fn() },
}));

// 画像の読み方。カードのサムネイルは CardThumbnails のテストで確かめているため、ここではまだないことにする(端末の保存・サーバに触らないように)
vi.mock("../../images/load", () => ({ loadImage: vi.fn(async () => undefined) }));

// 消えた後に選ぶ場所(trash-focus のテストで確かめている)
vi.mock("../trash-focus", () => ({ rememberNeighbor: vi.fn(), focusNeighbor: vi.fn() }));

// 送れるのを待っているか。いつ待っているとするかは、sync-status の結合テストで確かめている
vi.mock("../../sync/sync-status.svelte", () => ({
  syncStatus: { isWaiting: vi.fn(() => false) },
}));

const ID = "00000000-0000-4000-8000-000000000001";
const body = page.getByRole("textbox", { name: "メモ" });
const restoreButton = page.getByRole("button", { name: /^「.*」を復元$/ });
const deleteButton = page.getByRole("button", { name: /^「.*」を完全削除$/ });
const showAll = page.getByRole("button", { name: /を全て表示$/ });

async function shown(text: string, images: Memo["images"] = []) {
  await render(TrashCard, { memo: memo(ID, text, { trashedAt: 1, images }) });
}

it("本文は読むだけで、書き換えられない(直すときは、戻してから直す)", async () => {
  await shown("本文");
  await expect.element(body).toHaveValue("本文");
  await expect.element(body).toHaveAttribute("readonly");
  await userEvent.type(body, "足す");
  await expect.element(body).toHaveValue("本文");
  expect(memos.update).not.toHaveBeenCalled();
});

it("枠の線は、全てのメモのカードと同じく、いつもの線。本文を選んでいる間は、選んでいる所の枠にする", async () => {
  await shown("本文");
  const card = page.getByRole("article").element();
  expect(getComputedStyle(card).borderTopColor).toBe(lineColor());
  expect(hasSelectedFrame(card)).toBe(false);
  (body.element() as HTMLTextAreaElement).focus();
  expect(hasSelectedFrame(card)).toBe(true);
});

it("「復元」「完全削除」は、本文の右上に並べる(全てのメモのカードの削除と同じく、メモそのものへの操作は右上に置く)", async () => {
  await shown("本文");
  const card = page.getByRole("article").element().getBoundingClientRect();
  const body = page.getByRole("textbox").element().getBoundingClientRect();
  const restore = restoreButton.element().getBoundingClientRect();
  const deleteForever = page
    .getByRole("button", { name: /^「.*」を完全削除$/ })
    .element()
    .getBoundingClientRect();
  // 本文と同じ行の上の端にそろえ、本文の右に「復元」「完全削除」の順
  expect(restore.top).toBeCloseTo(body.top, 0);
  expect(deleteForever.top).toBeCloseTo(body.top, 0);
  expect(restore.left).toBeGreaterThanOrEqual(body.right);
  expect(deleteForever.left).toBeGreaterThan(restore.right);
  // 右の端は、枠の線(1px)と内側の余白(16px)の分だけ内側(全てのメモのカードの削除と同じ)
  expect(card.right - deleteForever.right).toBeCloseTo(17, 0);
});

it("「完全削除」だけを赤にする(取り消せないため)", async () => {
  await shown("本文");
  expect(await isErrorColor(deleteButton.element())).toBe(true);
  expect(await isErrorColor(restoreButton.element())).toBe(false);
});

it("復元・完全削除の読み上げの名前に、どのメモかを入れ(名前の付け方は memo-name のテスト)、吹き出しは操作の名前だけ", async () => {
  await shown("買い物\n牛乳");
  const restore = page.getByRole("button", { name: "「買い物」を復元" });
  const remove = page.getByRole("button", { name: "「買い物」を完全削除" });
  await expect.element(restore).toBeInTheDocument();
  await expect.element(remove).toBeInTheDocument();
  expect(await tooltipText(restore)).toBe("復元");
  expect(await tooltipText(remove)).toBe("完全削除");
});

it("「復元」を押したら、ゴミ箱から戻す", async () => {
  await shown("本文");
  await userEvent.click(restoreButton);
  expect(memos.restore).toHaveBeenCalledExactlyOnceWith(ID);
});

// 戻す・消す前に隣を覚え、消えた後(画面が変わった後)に選ぶ(押したボタンは、カードごと消えるため)
function expectNeighborFocused(action: (id: string) => void) {
  expect(rememberNeighbor).toHaveBeenCalledExactlyOnceWith(body.element());
  const order = (fn: (...args: never[]) => void) => vi.mocked(fn).mock.invocationCallOrder[0];
  expect(order(rememberNeighbor)).toBeLessThan(order(action));
  return expect.poll(() => order(focusNeighbor)).toBeGreaterThan(order(action));
}

it("「復元」を押したら、読み上げに伝える(カードが消えて隣を選ぶだけでは、戻したか分からないため)。続けて押しても、また伝える", async () => {
  await shown("本文");
  await render(Announcer);
  await expectAnnounced("ゴミ箱から戻しました。", () => userEvent.click(restoreButton));
  await expectAnnounced("ゴミ箱から戻しました。", () => userEvent.click(restoreButton));
});

it("「復元」を押したら、ゴミ箱の中の隣のカードを選ぶ", async () => {
  await shown("本文");
  await userEvent.click(restoreButton);
  await expectNeighborFocused(memos.restore);
});

// 確かめの画面の動き(「キャンセル」を選んだ状態で開く・Esc で閉じる等)は、ConfirmDialog のテストで確かめている
describe("完全に削除の確かめ", () => {
  const dialog = page.getByRole("dialog", { name: "完全に削除します。復元できません。" });

  it("「完全削除」を押したら、確かめる画面を出すだけで、まだ消さない", async () => {
    await shown("本文");
    await expect.element(dialog).not.toBeInTheDocument();
    await userEvent.click(deleteButton);
    await expect.element(dialog).toBeVisible();
    expect(memos.deleteForever).not.toHaveBeenCalled();
  });

  it("確かめたら、このメモを完全に削除する", async () => {
    await shown("本文");
    await userEvent.click(deleteButton);
    await userEvent.click(dialog.getByRole("button", { name: "完全に削除" }));
    expect(memos.deleteForever).toHaveBeenCalledExactlyOnceWith(ID);
  });

  it("確かめて消したら、読み上げに伝える。続けて消しても、また伝える", async () => {
    await shown("本文");
    await render(Announcer);
    const confirmed = async () => {
      await userEvent.click(deleteButton);
      await userEvent.click(dialog.getByRole("button", { name: "完全に削除" }));
    };
    await expectAnnounced("完全に削除しました。", confirmed);
    await expectAnnounced("完全に削除しました。", confirmed);
  });

  it("確かめて消したら、ゴミ箱の中の隣のカードを選ぶ。やめたら、何も覚えない", async () => {
    await shown("本文");
    await userEvent.click(deleteButton);
    await userEvent.click(dialog.getByRole("button", { name: "キャンセル" }));
    expect(rememberNeighbor).not.toHaveBeenCalled();
    await userEvent.click(deleteButton);
    await userEvent.click(dialog.getByRole("button", { name: "完全に削除" }));
    await expectNeighborFocused(memos.deleteForever);
  });
});

it("画像があれば、添付した画像を、このメモの画像として読んで出す(出し方は CardThumbnails のテスト)。大きく見るボタンの名前に、どのメモかを入れる", async () => {
  await shown("本文", [memoImage("i1"), memoImage("i2")]);
  await expect
    .poll(() => page.getByRole("list", { name: "添付した画像" }).getByRole("listitem").all())
    .toHaveLength(2);
  await expect
    .element(page.getByRole("button", { name: "「本文」の画像1を拡大表示" }))
    .toBeInTheDocument();
  await expect.poll(() => loadImage).toHaveBeenCalledWith(ID, "i1", "thumb");
});

it("本文を選んでも、画像を付けることも外すこともできない(ゴミ箱の中は読むだけ。直すときは、戻してから直す)", async () => {
  await shown("本文", [memoImage("i1")]);
  await userEvent.click(body);
  await expect.element(page.getByRole("button", { name: "画像1を削除" })).not.toBeInTheDocument();
  await expect.element(page.getByRole("button", { name: "画像を添付" })).not.toBeInTheDocument();
});

// たたむ・出すの細かい所は、CardBody のテストで確かめている
it("長い本文はたたみ、本文を選んでも全文を出さない(読むだけの欄として渡している)", async () => {
  await shown(lines(11));
  await expect.element(showAll).toBeInTheDocument();
  await userEvent.click(body);
  await expect.element(showAll).toBeInTheDocument();
});

it("送れるのを待っているメモには、本文・ボタンに重ならないように印を付ける(1行のメモでも)", async () => {
  vi.mocked(syncStatus.isWaiting).mockImplementation((id) => id === ID);
  onTestFinished(() => {
    vi.mocked(syncStatus.isWaiting).mockReset();
  });
  await shown("本文");
  const mark = page.getByRole("img", { name: "未送信" });
  await expect.element(mark).toBeVisible();
  // 本文・ボタンのどれにも重ならない(1行のメモでも)
  const icon = mark.element().getBoundingClientRect();
  for (const element of [
    page.getByRole("textbox").element(),
    page.getByRole("button", { name: /^「.*」を復元$/ }).element(),
    page.getByRole("button", { name: /^「.*」を完全削除$/ }).element(),
  ]) {
    const other = element.getBoundingClientRect();
    const overlaps =
      icon.left < other.right &&
      other.left < icon.right &&
      icon.top < other.bottom &&
      other.top < icon.bottom;
    expect(overlaps).toBe(false);
  }
});

it("印は、後から重ねて出す物(画面の下の知らせと同じ、重ねる順を決めていない固定の物)より手前に出ない", async () => {
  vi.mocked(syncStatus.isWaiting).mockImplementation((id) => id === ID);
  onTestFinished(() => {
    vi.mocked(syncStatus.isWaiting).mockReset();
  });
  await shown("本文");
  const mark = page.getByRole("img", { name: "未送信" }).element().getBoundingClientRect();
  const cover = document.body.appendChild(document.createElement("div"));
  onTestFinished(() => cover.remove());
  Object.assign(cover.style, {
    position: "fixed",
    left: `${mark.left}px`,
    top: `${mark.top}px`,
    width: `${mark.width}px`,
    height: `${mark.height}px`,
  });
  expect(document.elementFromPoint(mark.left + 2, mark.top + 2)).toBe(cover);
});
