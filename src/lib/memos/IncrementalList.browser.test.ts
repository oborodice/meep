import { createRawSnippet } from "svelte";
import { expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import IncrementalList, { STEP } from "./IncrementalList.svelte";
import { scrollPageTo, scrollToBottom } from "../../test/scroll";
import { DEFAULT_SIZE, setViewport } from "../../test/viewport";
import { quietPeriod } from "../../test/wait";

type Entry = { id: string; label: string };

// 120件(STEP の2倍と少し)。番号を名前に入れる
const many: Entry[] = Array.from({ length: STEP * 2 + 20 }, (_, i) => ({
  id: `e${i}`,
  label: `項目${i}`,
}));
// カードの代わり(カードくらいの高さにし、出した分が画面に収まらないようにする)
const item = createRawSnippet((entry: () => Entry) => ({
  render: () => `<p style="height: 60px">${entry().label}</p>`,
}));

const items = page.getByRole("listitem");
const count = () => document.querySelectorAll("li").length;

function show(list: Entry[]) {
  return render(IncrementalList<Entry>, { items: list, item });
}

it(`最初は、上から ${STEP} 件だけ出す`, async () => {
  await show(many);
  await expect.element(items.nth(STEP - 1)).toHaveTextContent(`項目${STEP - 1}`);
  expect(count()).toBe(STEP);
});

it(`下までスクロールすると、次の ${STEP} 件を足す`, async () => {
  await show(many);
  await expect.poll(count).toBe(STEP);
  scrollToBottom();
  await expect.poll(count).toBe(STEP * 2);
  await expect.element(items.nth(STEP * 2 - 1)).toHaveTextContent(`項目${STEP * 2 - 1}`);
  scrollToBottom();
  await expect.poll(count).toBe(many.length);
});

// 全部出した後も見張っていると、下の端で足した件数だけが増え続け、後で並べるものが増えたとき一度に多く出る
it("全部出したら、それ以上は足さない(後で並べるものが増えても、出す件数は増えていない)", async () => {
  const { rerender } = await show(many);
  for (const expected of [STEP * 2, many.length]) {
    scrollToBottom();
    await expect.poll(count).toBe(expected);
  }
  // 下の端にいる間、見張りが残っていれば足し続ける。その時間を置く
  scrollToBottom();
  await quietPeriod();
  scrollPageTo(0);
  const more = Array.from({ length: STEP * 6 }, (_, i) => ({ id: `m${i}`, label: `項目${i}` }));
  await rerender({ items: more });
  await expect.element(items.nth(0)).toHaveTextContent("項目0");
  expect(count()).toBe(STEP * 3);
});

it(`何度足しても、1回に足すのは ${STEP} 件ずつ(足し終えた見張りを残さない)`, async () => {
  const longer = Array.from({ length: STEP * 4 }, (_, i) => ({ id: `l${i}`, label: `項目${i}` }));
  await show(longer);
  await expect.poll(count).toBe(STEP);
  for (const expected of [STEP * 2, STEP * 3, STEP * 4]) {
    scrollToBottom();
    await expect.poll(count).toBe(expected);
  }
});

it("一番下に着く前(残り1画面分を切ったところ)で足す(続きを待たずに読み進められるように)", async () => {
  await show(many);
  await expect.poll(count).toBe(STEP);
  // 出した分の下の端が、画面の下の端から半画面分だけ下にある所までスクロールする
  const list = page.getByRole("list").element();
  const bottom = list.getBoundingClientRect().bottom + window.scrollY;
  scrollPageTo(bottom - window.innerHeight * 1.5);
  expect(list.getBoundingClientRect().bottom).toBeGreaterThan(window.innerHeight);
  await expect.poll(count).toBe(STEP * 2);
});

it(`${STEP} 件以下なら、全部出す`, async () => {
  await show(many.slice(0, STEP));
  await expect.poll(count).toBe(STEP);
});

it("画面が縦に長く、出した分が画面に収まるうちは、スクロールしなくても続けて足す", async () => {
  await setViewport({ ...DEFAULT_SIZE, height: 20000 });
  await show(many);
  await expect.poll(count).toBe(many.length);
});

it("並べるものが変わっても(書いた・受け取った)、出している件数はそのまま", async () => {
  const { rerender } = await show(many);
  scrollToBottom();
  await expect.poll(count).toBe(STEP * 2);
  scrollPageTo(0);
  await rerender({ items: [{ id: "new", label: "新しい項目" }, ...many] });
  await expect.element(items.nth(0)).toHaveTextContent("新しい項目");
  expect(count()).toBe(STEP * 2);
});

it("並べるものが変わっても、同じ項目の要素はそのまま使う(書いている途中のカードを、作り直さない)", async () => {
  const { rerender } = await show(many.slice(0, 3));
  await expect.element(items.nth(0)).toHaveTextContent("項目0");
  const first = items.nth(0).element();
  await rerender({ items: [{ id: "new", label: "新しい項目" }, ...many.slice(0, 3)] });
  await expect.element(items.nth(0)).toHaveTextContent("新しい項目");
  expect(items.nth(1).element()).toBe(first);
});

it("行は、プログラムからは選べ、Tab ではたどらない(行の中だけをたどる)", async () => {
  const button = createRawSnippet((entry: () => Entry) => ({
    render: () => `<button>${entry().label}</button>`,
  }));
  await render(IncrementalList<Entry>, { items: many.slice(0, 2), item: button });
  const first = items.nth(0).element() as HTMLElement;
  first.focus();
  expect(document.activeElement).toBe(first);
  await userEvent.tab();
  await expect.element(page.getByRole("button", { name: "項目0" })).toHaveFocus();
  await userEvent.tab();
  await expect.element(page.getByRole("button", { name: "項目1" })).toHaveFocus();
});
