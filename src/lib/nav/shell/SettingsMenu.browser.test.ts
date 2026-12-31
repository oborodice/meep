import { createRawSnippet } from "svelte";
import { expect, it, onTestFinished } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { cssColor, lineColor } from "../../../test/color";
import { reserveTop } from "../../focus/scroll-padding";
import SettingsMenu from "./SettingsMenu.svelte";
import { scrollPageTo } from "../../../test/scroll";
import { animationsDone } from "../../../test/wait";

const gear = page.getByRole("button", { name: "設定" });
const inside = page.getByRole("button", { name: "中の項目" });
const outside = page.getByRole("button", { name: "外" });

// メニューが開いているか(閉じた中身は、名前で探せないため、メニューそのものを見る)
function isOpen(): boolean {
  return document.querySelector("[popover]")!.matches(":popover-open");
}

// 右の端に置いた歯車と、メニューの外の場所を出す(本物と同じく、歯車を右端に置く)
async function show() {
  const children = createRawSnippet(() => ({
    render: () => `<button type="button">中の項目</button>`,
  }));
  const { container } = await render(SettingsMenu, { children });
  // 並べ方は style で付ける(テストのファイルは Tailwind が読まないため、部品で使っていないクラスは効かない)
  Object.assign(container.style, {
    display: "flex",
    justifyContent: "flex-end",
    padding: "0.5rem",
  });
  container.insertAdjacentHTML(
    "afterbegin",
    `<button type="button" style="position: fixed; bottom: 0.5rem; left: 0.5rem">外</button>`,
  );
}

// 開くときの動き(daisyUI。少し縮めた所から広げる)が終わるのを待つ。終わる前は、大きさが本物より小さい
function opened(): Promise<void> {
  return animationsDone(document.querySelector("[popover]")!);
}

it("閉じて始め、歯車を押すと中身を出す", async () => {
  await show();
  expect(isOpen()).toBe(false);
  await gear.click();
  await expect.element(inside).toBeVisible();
});

it("開いたメニューは、「設定」という名前のまとまりにする(読み上げで、どこまでがメニューかが分かるように)", async () => {
  await show();
  await gear.click();
  await expect
    .element(page.getByRole("group", { name: "設定" }))
    .toContainElement(inside.element());
});

it("外を選んだまま開いても、次に選択が外のほかの所へ移ったら閉じる(移った先を覆わないように)", async () => {
  await show();
  const elsewhere = document.createElement("button");
  outside.element().after(elsewhere);
  (outside.element() as HTMLElement).focus();
  document.querySelector<HTMLElement>("[popover]")!.showPopover();
  expect(isOpen()).toBe(true);
  elsewhere.focus();
  expect(isOpen()).toBe(false);
});

it("もう一度押す・Esc・外を押すと閉じる", async () => {
  await show();
  await gear.click();
  await gear.click();
  expect(isOpen()).toBe(false);

  await gear.click();
  await userEvent.keyboard("{Escape}");
  expect(isOpen()).toBe(false);

  await gear.click();
  await outside.click();
  expect(isOpen()).toBe(false);
});

it("Tab でメニューの外へ移ったら閉じる(開いたままだと、移った先を覆って隠すことがあるため)", async () => {
  await show();
  await gear.click();
  await expect.element(inside).toBeVisible();
  (inside.element() as HTMLElement).focus();
  (outside.element() as HTMLElement).focus();
  expect(isOpen()).toBe(false);
  await expect.element(outside).toHaveFocus();
});

it("中を選んだまま、押しても選択の移らない所(カードの画像等)を押して閉じたら、歯車を選ぶ(選択をページの頭に落とさない)", async () => {
  await show();
  outside.element().addEventListener("pointerdown", (e) => e.preventDefault());
  await gear.click();
  (inside.element() as HTMLElement).focus();
  await outside.click();
  expect(isOpen()).toBe(false);
  await expect.element(gear).toHaveFocus();
});

it("一覧の途中で、中を選んだまま Esc で閉じ、歯車を選んでも、ページは動かない", async () => {
  await show();
  const { style } = gear.element().parentElement!;
  // 本物と同じく、歯車をスクロールしても上に残し、その高さを、隠れる所としてブラウザに伝える(AppShell.svelte)
  Object.assign(style, { position: "sticky", top: "0" });
  onTestFinished(reserveTop(gear.element().parentElement!.offsetHeight));
  document.body.style.height = "3000px";
  onTestFinished(() => void (document.body.style.height = ""));
  scrollPageTo(1000);
  document.querySelector<HTMLElement>("[popover]")!.showPopover();
  (inside.element() as HTMLElement).focus({ preventScroll: true });
  await userEvent.keyboard("{Escape}");
  await expect.element(gear).toHaveFocus();
  expect(window.scrollY).toBe(1000);
});

it("中で選んでいたものから選択が外れ、ページの頭に落ちても閉じない(移った先を覆うことはないため)", async () => {
  await show();
  await gear.click();
  (inside.element() as HTMLElement).focus();
  (inside.element() as HTMLElement).blur();
  expect(document.activeElement).toBe(document.body);
  await expect.element(inside).toBeVisible();
  expect(isOpen()).toBe(true);
});

it("中から歯車へ戻ったとき・中の確かめの画面へ移ったときは閉じない", async () => {
  await show();
  // 中の確かめの画面をまねる(閉じている間は、名前で探せないため、メニューの中から探す)
  const dialog = document.createElement("dialog");
  dialog.innerHTML = `<button type="button">確かめのボタン</button>`;
  document.querySelector("[popover] button")!.after(dialog);
  await gear.click();
  (inside.element() as HTMLElement).focus();
  dialog.showModal();
  await expect.element(page.getByRole("button", { name: "確かめのボタン" })).toHaveFocus();
  dialog.close();
  (gear.element() as HTMLElement).focus();
  expect(isOpen()).toBe(true);
});

it("中を押しても閉じない(テーマを選び直す・サインアウトを確かめる間、開いたままにする)", async () => {
  await show();
  await gear.click();
  await inside.click();
  await expect.element(inside).toBeVisible();
});

it("歯車のすぐ下に、右の端をそろえて出す(画面の右端からはみ出さない)", async () => {
  await show();
  await gear.click();
  await expect.element(inside).toBeVisible();
  await opened();
  const button = gear.element().getBoundingClientRect();
  const menu = inside.element().closest("[popover]")!.getBoundingClientRect();
  expect(menu.top).toBeGreaterThanOrEqual(button.bottom);
  expect(menu.top - button.bottom).toBeLessThan(16);
  expect(Math.abs(menu.right - button.right)).toBeLessThan(1);
  expect(menu.right).toBeLessThanOrEqual(window.innerWidth);
});

it("中身が画面の下に収まらなければ、残る高さまでにし、スクロールして終わりまで見られる(文字が大きいとき・画面が低いとき)", async () => {
  await show();
  document.querySelector<HTMLElement>("[popover] button")!.style.height = "2000px";
  await gear.click();
  await opened();
  const menu = inside.element().closest("[popover]")!;
  expect(menu.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
  expect(menu.getBoundingClientRect().top).toBeGreaterThanOrEqual(
    gear.element().getBoundingClientRect().bottom,
  );
  // 隠していても動く scrollTop ではなく、利用者と同じくホイールで動かす
  await userEvent.wheel(menu, { delta: { y: 5000 } });
  await expect
    .poll(() => inside.element().getBoundingClientRect().bottom)
    .toBeLessThanOrEqual(window.innerHeight);
});

it("枠の線は、ほかの線と同じ色(ページと見分けられるように)", async () => {
  await show();
  await gear.click();
  await expect.element(inside).toBeVisible();
  const menu = document.querySelector("[popover]")!;
  expect(getComputedStyle(menu).borderTopColor).toBe(lineColor());
});

it("開いている間は、歯車に薄い背景を付け(どのボタンで開いたかが分かるように)、閉じたら外す", async () => {
  await show();
  await gear.click();
  // マウスを乗せたときの背景と見分けるため、マウスはメニューの中に移し、その背景が消える動きを待つ
  // (待たないと、消えかけの背景を見て、開いている間の背景がなくても通ってしまう)
  await inside.hover();
  await animationsDone(gear.element());
  await expect
    .poll(() => getComputedStyle(gear.element()).backgroundColor)
    .toBe(cssColor("color-mix(in oklab, var(--color-base-content) 10%, transparent)"));
  // 外を押して閉じる(Esc では選択が歯車に戻り、キーボードで選んだときの背景が付くため)
  await outside.click();
  await expect
    .poll(() => getComputedStyle(gear.element()).backgroundColor)
    .toBe("rgba(0, 0, 0, 0)");
});

it("中身の後ろに画面に出ない要素(確かめの dialog)が続いても、下の余白は上と同じ", async () => {
  await show();
  // サインアウトのボタンの後ろに、確かめの画面が続く形をまねる(閉じている間は、名前で探せないため、メニューの中から探す)
  document.querySelector("[popover] button")!.after(document.createElement("dialog"));
  await gear.click();
  await expect.element(inside).toBeVisible();
  await opened();
  const menu = inside.element().closest("[popover]")!.getBoundingClientRect();
  const item = inside.element().getBoundingClientRect();
  expect(menu.bottom - item.bottom).toBeCloseTo(item.top - menu.top, 0);
});
