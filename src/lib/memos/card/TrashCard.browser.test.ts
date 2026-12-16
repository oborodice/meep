import { describe, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { cssColor } from "../../../test/color";
import type { Memo } from "#shared/memo";
import { memo, memoImage } from "#shared/test/memo";
import { lines } from "../../../test/lines";
import TrashCard from "./TrashCard.svelte";
import { memos } from "../memos.svelte";
import { syncStatus } from "../../sync/sync-status.svelte";

// メモの状態の変え方。端末の保存・送信は、memos の結合テストで確かめている
vi.mock("../memos.svelte", () => ({
  memos: { update: vi.fn(), restore: vi.fn(), deleteForever: vi.fn() },
}));

// 画像の読み方。カードのサムネイルは CardThumbnails のテストで確かめているため、ここではまだないことにする(端末の保存・サーバーに触らないように)
vi.mock("../../images/load", () => ({ loadImage: vi.fn(async () => undefined) }));

// 送れるのを待っているか。いつ待っているとするかは、sync-status の結合テストで確かめている
vi.mock("../../sync/sync-status.svelte", () => ({
  syncStatus: { isWaiting: vi.fn(() => false) },
}));

const ID = "00000000-0000-4000-8000-000000000001";
const body = page.getByRole("textbox", { name: "メモ" });
const restoreButton = page.getByRole("button", { name: "復元" });
const deleteButton = page.getByRole("button", { name: "完全削除" });
const showAll = page.getByRole("button", { name: "全て表示" });

async function shown(text: string, ondelete = vi.fn(), images: Memo["images"] = []) {
  await render(TrashCard, { memo: memo(ID, text, { trashedAt: 1, images }), ondelete });
  return ondelete;
}

it("本文は読むだけで、書き換えられない(直すときは、戻してから直す)", async () => {
  await shown("本文");
  await expect.element(body).toHaveValue("本文");
  await expect.element(body).toHaveAttribute("readonly");
  await userEvent.type(body, "足す");
  await expect.element(body).toHaveValue("本文");
  expect(memos.update).not.toHaveBeenCalled();
});

it("枠の線は、全てのメモのカードと同じく、文字の色の20%。本文を選んでいる間は60%に濃くする", async () => {
  await shown("本文");
  const card = page.getByRole("article").element();
  expect(getComputedStyle(card).borderTopColor).toBe(
    cssColor("color-mix(in oklab, var(--color-base-content) 20%, transparent)"),
  );
  (body.element() as HTMLTextAreaElement).focus();
  expect(getComputedStyle(card).borderTopColor).toBe(
    cssColor("color-mix(in oklab, var(--color-base-content) 60%, transparent)"),
  );
});

it("「復元」「完全削除」はアイコンで出し、マウスを重ねたときにも名前を出す", async () => {
  await shown("本文");
  for (const [button, name] of [
    [restoreButton, "復元"],
    [deleteButton, "完全削除"],
  ] as const) {
    await expect.element(button).toHaveAttribute("title", name);
    await expect.element(button).toHaveTextContent("");
    expect(button.element().querySelector("svg")).not.toBeNull();
  }
});

it("「復元」「完全削除」は、本文の右上に並べる(全てのメモのカードの削除と同じく、メモそのものへの操作は右上に置く)", async () => {
  await shown("本文");
  const card = page.getByRole("article").element().getBoundingClientRect();
  const body = page.getByRole("textbox").element().getBoundingClientRect();
  const restore = restoreButton.element().getBoundingClientRect();
  const deleteForever = page
    .getByRole("button", { name: "完全削除" })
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

it("「復元」を押したら、ゴミ箱から戻す", async () => {
  await shown("本文");
  await userEvent.click(restoreButton);
  expect(memos.restore).toHaveBeenCalledExactlyOnceWith(ID);
});

it("「完全削除」を押したら、確かめるよう知らせるだけで、まだ消さない", async () => {
  const ondelete = await shown("本文");
  await userEvent.click(deleteButton);
  expect(ondelete).toHaveBeenCalledOnce();
  expect(memos.deleteForever).not.toHaveBeenCalled();
});

it("画像があれば、添付した画像を出す(出し方は CardThumbnails のテスト)", async () => {
  await shown("本文", vi.fn(), [memoImage("i1"), memoImage("i2")]);
  await expect
    .poll(() => page.getByRole("list", { name: "添付した画像" }).getByRole("listitem").all())
    .toHaveLength(2);
});

it("本文を選んでも、画像を付けることも外すこともできない(ゴミ箱の中は読むだけ。直すときは、戻してから直す)", async () => {
  await shown("本文", vi.fn(), [memoImage("i1")]);
  await userEvent.click(body);
  await expect.element(page.getByRole("button", { name: "画像1を削除" })).not.toBeInTheDocument();
  await expect.element(page.getByRole("button", { name: "画像を添付" })).not.toBeInTheDocument();
});

describe("長い本文", () => {
  it("10行を超えたら、たたんで出し、「全て表示」で全文を出す", async () => {
    await shown(lines(11));
    const textarea = body.element() as HTMLTextAreaElement;
    await expect.poll(() => textarea.clientHeight).toBeLessThan(textarea.scrollHeight);
    await userEvent.click(showAll);
    await expect.poll(() => textarea.clientHeight).toBeGreaterThanOrEqual(textarea.scrollHeight);
  });

  it("10行まではたたまず、「全て表示」も出さない", async () => {
    await shown(lines(10));
    await expect.element(body).toBeVisible();
    await expect.element(showAll).not.toBeInTheDocument();
  });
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
    page.getByRole("button", { name: "復元" }).element(),
    page.getByRole("button", { name: "完全削除" }).element(),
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
