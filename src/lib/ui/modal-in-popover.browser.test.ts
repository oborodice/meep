import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { reserveTop } from "../focus/scroll-padding";
import { releasePopover, showModalInPopover } from "./modal-in-popover";
import { closePopoversOnShowModal } from "../../test/old-show-modal";
import { scrollPageTo } from "../../test/scroll";

// 開いた順
let opened: Element[];
beforeEach(() => {
  opened = closePopoversOnShowModal();
});

// gear で開いた popover の中の opener を選び、中の dialog を開く
function openInPopover() {
  const gear = document.createElement("button");
  gear.setAttribute("popovertarget", "menu");
  const popover = document.createElement("div");
  popover.id = "menu";
  popover.popover = "auto";
  const opener = document.createElement("button");
  const dialog = document.createElement("dialog");
  dialog.append(document.createElement("button"));
  popover.append(opener, dialog);
  document.body.append(gear, popover);
  onTestFinished(() => {
    gear.remove();
    popover.remove();
  });
  gear.click();
  opener.focus();
  showModalInPopover(dialog);
  return { gear, popover, opener, dialog };
}

const isOpen = (popover: Element) => popover.matches(":popover-open");

it("popover を開いたまま、その手前に dialog を出す", () => {
  const { popover, dialog } = openInPopover();
  expect(isOpen(popover)).toBe(true);
  expect(dialog.checkVisibility()).toBe(true);
  expect(opened.at(-1)).toBe(dialog);
});

it("外を選ぶと閉じる popover(設定のメニュー)でも、外(書いている欄)を選んだまま開いた dialog を出し、閉じたら外に選択を戻す", () => {
  const { popover, dialog } = openInPopover();
  dialog.close();
  releasePopover(dialog);
  const field = document.body.appendChild(document.createElement("textarea"));
  field.focus();
  const hide = () => popover.hidePopover();
  field.addEventListener("focusin", hide);
  onTestFinished(() => field.remove());
  showModalInPopover(dialog);
  expect(isOpen(popover)).toBe(true);
  expect(dialog.checkVisibility()).toBe(true);
  expect(opened.at(-1)).toBe(dialog);
  dialog.close();
  releasePopover(dialog);
  expect(document.activeElement).toBe(field);
  expect(popover.popover).toBe("auto");
});

it("閉じても、一覧は動かない(popover を開くボタンは、上に貼り付く列にある)", () => {
  const { gear, dialog } = openInPopover();
  gear.style.cssText = "display: block; position: sticky; top: 0";
  const list = document.body.appendChild(document.createElement("div"));
  onTestFinished(() => list.remove());
  list.style.height = "5000px";
  // アプリは、上の列の高さの分を空けてスクロールさせる(その中にあるものを選ぶと、動く)
  onTestFinished(reserveTop(100));
  scrollPageTo(900);
  dialog.close();
  releasePopover(dialog);
  expect(window.scrollY).toBe(900);
});

it("popover を閉じないブラウザでは、popover にも、開くボタンの選択にも触れない", () => {
  vi.restoreAllMocks();
  const { gear, popover, dialog } = openInPopover();
  const touched = vi.fn();
  popover.addEventListener("beforetoggle", touched);
  gear.addEventListener("focus", touched);
  dialog.close();
  releasePopover(dialog);
  showModalInPopover(dialog);
  expect(touched).not.toHaveBeenCalled();
});

it("popover の外の dialog は、そのまま開く", () => {
  const dialog = document.body.appendChild(document.createElement("dialog"));
  onTestFinished(() => dialog.remove());
  showModalInPopover(dialog);
  expect(opened).toEqual([dialog]);
});

it("閉じたら、開いたボタンに選択を戻し、次の Esc で popover を閉じて、popover を開いたボタンを選ぶ", async () => {
  const { gear, popover, opener, dialog } = openInPopover();
  dialog.close();
  releasePopover(dialog);
  expect(isOpen(popover)).toBe(true);
  expect(document.activeElement).toBe(opener);
  await userEvent.keyboard("{Escape}");
  expect(isOpen(popover)).toBe(false);
  expect(document.activeElement).toBe(gear);
});

it("中の次の dialog がもう開いていれば、popover もその重なりも変えない", () => {
  const { popover, dialog } = openInPopover();
  dialog.close();
  const next = popover.appendChild(document.createElement("dialog"));
  showModalInPopover(next);
  releasePopover(dialog);
  expect(isOpen(popover)).toBe(true);
  expect(opened.at(-1)).toBe(next);
});

it("dialog の間に popover が閉じられていたら(サインインが切れた等)、開き直さず、自分で閉じるものに戻す", () => {
  const { popover, dialog } = openInPopover();
  popover.hidePopover();
  dialog.close();
  releasePopover(dialog);
  expect(isOpen(popover)).toBe(false);
  expect(popover.popover).toBe("auto");
});
