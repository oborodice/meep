import { expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { tick } from "svelte";
import Announcer, { announce } from "./Announcer.svelte";
import { NOTICE_SHOWN_MS } from "../shown-for.svelte";
import { useFakeTimeouts } from "#shared/test/fake-timeouts";
import { noticeBox } from "../../test/notice";
import { openDialog } from "../../test/open-dialog";
import { isVisuallyHidden } from "../../test/visually-hidden";

const region = page.getByRole("status");

it("知らせる前から、控えめな読み上げの囲みを空のまま置いておく(前からある囲みでないと、読まれないことがあるため)", async () => {
  await render(Announcer);
  // 待つと、出ていても、消す時間が過ぎて消えるため、すぐ見る
  await tick();
  expect(region.element().textContent!.trim()).toBe("");
});

it("知らせたら、同じ囲みに文を入れる。見せずに、読み上げだけに伝える", async () => {
  await render(Announcer);
  const element = region.element();
  announce("画像を削除しました。");
  await expect.element(region).toHaveTextContent("画像を削除しました。");
  expect(region.element()).toBe(element);
  expect(isVisuallyHidden(element)).toBe(true);
});

it("onScreen なら、同じ囲みのまま、見える知らせとしても出す。次の知らせは、また読み上げだけに戻す", async () => {
  await render(Announcer);
  const element = region.element();
  announce("メモを戻しました。", { onScreen: true });
  const text = page.getByText("メモを戻しました。");
  await expect.element(text).toBeVisible();
  expect(region.element()).toBe(element);
  expect(isVisuallyHidden(element)).toBe(false);
  // 読み上げで2度読まれないよう、文は1つだけ
  expect(text.elements()).toHaveLength(1);
  announce("画像を削除しました。");
  await expect.element(region).toHaveTextContent("画像を削除しました。");
  expect(isVisuallyHidden(element)).toBe(true);
});

it("今した操作の結果ではないこと(background)は、画面に出している知らせを消してまでは伝えない", async () => {
  await render(Announcer);
  announce("メモを戻しました。", { onScreen: true });
  announce("画像を1枚添付しました。", { background: true });
  await expect.element(region).toHaveTextContent("メモを戻しました。");
  expect(isVisuallyHidden(region.element())).toBe(false);
  // 読み上げだけに伝えているものには、ふつうに替わる
  announce("画像を削除しました。");
  announce("画像を1枚添付しました。", { background: true });
  await expect.element(region).toHaveTextContent("画像を1枚添付しました。");
});

it("今した操作の結果ではないこと(background)も、画面に出していた知らせが消えた後なら伝える", async () => {
  await render(Announcer);
  useFakeTimeouts();
  announce("メモを戻しました。", { onScreen: true });
  vi.advanceTimersByTime(NOTICE_SHOWN_MS);
  announce("画像を1枚添付しました。", { background: true });
  await tick();
  expect(region.element().textContent!.trim()).toBe("画像を1枚添付しました。");
});

it("画面にも出す文は、空白のない長い名前が入っていても、狭い画面で知らせからはみ出さない", async () => {
  const { container } = await render(Announcer);
  container.style.width = "240px";
  announce(`「${"W".repeat(40)}」を戻しました。`, { onScreen: true });
  const text = page.getByText(/戻しました。$/);
  await expect.element(text).toBeVisible();
  const box = noticeBox(text.element());
  expect(box.getBoundingClientRect().width).toBeLessThanOrEqual(240);
  expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
});

it("続けて同じ文を知らせたら、入れ直す(また読むように)", async () => {
  await render(Announcer);
  announce("ゴミ箱から戻しました。");
  await expect.element(region).toHaveTextContent("ゴミ箱から戻しました。");
  const first = region.element().firstElementChild;
  announce("ゴミ箱から戻しました。");
  await expect.poll(() => region.element().firstElementChild).not.toBe(first);
  await expect.element(region).toHaveTextContent("ゴミ箱から戻しました。");
});

it("ほかの文を知らせたら、その文に替える", async () => {
  await render(Announcer);
  announce("ゴミ箱から戻しました。");
  announce("完全に削除しました。");
  await expect.element(region).toHaveTextContent("完全に削除しました。");
  await expect.element(region).not.toHaveTextContent("ゴミ箱から戻しました。");
});

it("知らせを出しておく時間が過ぎたら消す(残すと、後で見て回ったときに古い知らせを読むため)", async () => {
  await render(Announcer);
  useFakeTimeouts();
  announce("カテゴリを削除しました。");
  vi.advanceTimersByTime(NOTICE_SHOWN_MS - 1);
  await tick();
  expect(region.element().textContent!.trim()).toBe("カテゴリを削除しました。");
  vi.advanceTimersByTime(1);
  await tick();
  expect(region.element().textContent!.trim()).toBe("");
});

it("消したら、出していた知らせも消す(サインインし直して出し直したときに、前の知らせを読まないように)", async () => {
  const { unmount } = await render(Announcer);
  announce("画像を削除しました。");
  await expect.element(region).toHaveTextContent("画像を削除しました。");
  unmount();
  await render(Announcer);
  // 待つと、出しておく時間が過ぎて消えるため、出し直した所ですぐ見る
  expect(region.element().textContent!.trim()).toBe("");
});

it("モーダルの dialog が開いている間に知らせたら、閉じてから文を入れる(後ろの知らせは、読み上げに出ないため)", async () => {
  await render(Announcer);
  const dialog = openDialog();
  announce("カテゴリを追加しました。");
  await tick();
  expect(region.element().textContent!.trim()).toBe("");
  dialog.close();
  await expect.element(region).toHaveTextContent("カテゴリを追加しました。");
});

it("囲みごと止まっている間(サインイン画面に切り替わった)に知らせたら、また使えるようになってから文を入れる", async () => {
  const { container } = await render(Announcer);
  container.inert = true;
  announce("カテゴリを追加しました。");
  await tick();
  expect(container.textContent!.trim()).toBe("");
  container.inert = false;
  await expect.element(region).toHaveTextContent("カテゴリを追加しました。");
});
