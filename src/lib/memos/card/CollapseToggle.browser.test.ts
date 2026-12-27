import { expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Collapsible } from "./collapsible.svelte";
import CollapseToggle from "./CollapseToggle.svelte";
import { measure, measuredTextarea } from "../../../test/measured-textarea";
import { tooltipText } from "../../../test/tooltip";
import { isUpsideDown } from "../../../test/upside-down";

const button = page.getByRole("button");
// 1行を超えたら長い(measured-textarea.ts の入力欄の1行には「あ」が9文字入る)。
// 入力欄は1行分の高さにする(既定の2行のままだと、1行の本文でも中身の高さが2行分になるため)
const LONG = "あ".repeat(10);

// 長いかは、本物の Collapsible に入力欄を付けて測らせて決める(測り方は collapsible のテストで確かめている)
function collapsible(long: boolean, input = measuredTextarea("")): Collapsible {
  const c = new Collapsible(1);
  measure(input, long ? LONG : "あ", { rows: 1, overflowHidden: true });
  onTestFinished(c.attach(input));
  return c;
}

const card = document.createElement("article");
const NAME = "「買い物」";

it("長くなければ出さない", async () => {
  await render(CollapseToggle, { collapsible: collapsible(false), card: () => card, name: NAME });
  await expect.element(button).not.toBeInTheDocument();
});

it("読み上げの名前は、押すと何が起きるかで、たたんでいる間は「全て表示」、開いている間は「折りたたむ」。どのメモかも入れる", async () => {
  const c = collapsible(true);
  await render(CollapseToggle, { collapsible: c, card: () => card, name: NAME });
  await expect.element(button).toHaveAccessibleName("「買い物」を全て表示");
  c.expand();
  await expect.element(button).toHaveAccessibleName("「買い物」を折りたたむ");
  // 名前で押すと何が起きるかを伝えるため、開いているかは別に伝えない(二重に伝えると紛らわしい)
  expect(button.element().hasAttribute("aria-expanded")).toBe(false);
});

it("吹き出しの名前は、たたんでいる間は「全て表示」、開いている間は「折りたたむ」", async () => {
  const c = collapsible(true);
  await render(CollapseToggle, { collapsible: c, card: () => card, name: NAME });
  expect(await tooltipText(button)).toBe("全て表示");
  c.expand();
  expect(await tooltipText(button)).toBe("折りたたむ");
});

it("山形は、たたんでいる間は下向き、開いている間は上向き(向きで、押すと何が起きるかを示す)", async () => {
  const c = collapsible(true);
  await render(CollapseToggle, { collapsible: c, card: () => card, name: NAME });
  const pointsUp = () => isUpsideDown(button.element().querySelector("svg")!);
  expect(pointsUp()).toBe(false);
  c.expand();
  await expect.poll(pointsUp).toBe(true);
});

it("押すと、カードを渡して切り替える", async () => {
  const c = collapsible(true);
  const toggle = vi.spyOn(c, "toggle").mockImplementation(() => {});
  await render(CollapseToggle, { collapsible: c, card: () => card, name: NAME });
  await userEvent.click(button);
  expect(toggle).toHaveBeenCalledExactlyOnceWith(card);
});

it("渡したクラスを付ける(置く場所ごとの見た目)", async () => {
  // 横に並べる列に置き、右の端に寄せるクラスを渡す
  const row = document.body.appendChild(document.createElement("div"));
  onTestFinished(() => row.remove());
  row.style.display = "flex";
  row.style.width = "300px";
  await render(CollapseToggle, {
    target: row,
    props: { collapsible: collapsible(true), card: () => card, name: NAME, class: "ml-auto" },
  });
  expect(button.element().getBoundingClientRect().right).toBe(row.getBoundingClientRect().right);
});

it("選んでいる間に、ほかの端末・タブで本文が短くなってボタンが消えるなら、カードの「画像を添付」を選ぶ(押そうとしたキーで、本文を変えないように)", async () => {
  const card = document.body.appendChild(document.createElement("article"));
  onTestFinished(() => card.remove());
  const body = card.appendChild(document.createElement("textarea"));
  const c = collapsible(true, body);
  await render(CollapseToggle, {
    target: card,
    props: { collapsible: c, card: () => card, name: NAME },
  });
  const toggle = button.element() as HTMLElement;
  toggle.focus();
  const picker = card.appendChild(document.createElement("button"));
  picker.dataset.imagePick = "";
  body.value = "あ";
  c.measure();
  await expect.poll(() => toggle.isConnected).toBe(false);
  expect(document.activeElement).toBe(picker);
});

it("「画像を添付」のないカード(ゴミ箱)で、選んでいるボタンが消えるなら、カードの行を選ぶ", async () => {
  const row = document.body.appendChild(document.createElement("li"));
  onTestFinished(() => row.remove());
  row.tabIndex = -1;
  const card = row.appendChild(document.createElement("article"));
  card.dataset.memoId = "m";
  const body = card.appendChild(document.createElement("textarea"));
  const c = collapsible(true, body);
  await render(CollapseToggle, {
    target: card,
    props: { collapsible: c, card: () => card, name: NAME },
  });
  const toggle = button.element() as HTMLElement;
  toggle.focus();
  body.value = "あ";
  c.measure();
  await expect.poll(() => toggle.isConnected).toBe(false);
  expect(document.activeElement).toBe(row);
});

it("本文を短くしてボタンが消えても、本文を選んでいたなら、そのまま(打っている途中で離れないように)", async () => {
  const card = document.body.appendChild(document.createElement("article"));
  onTestFinished(() => card.remove());
  const body = card.appendChild(document.createElement("textarea"));
  const c = collapsible(true, body);
  await render(CollapseToggle, {
    target: card,
    props: { collapsible: c, card: () => card, name: NAME },
  });
  card.appendChild(document.createElement("button")).dataset.imagePick = "";
  body.focus();
  body.value = "あ";
  c.measure();
  await expect.element(page.getByRole("button", { name: NAME })).not.toBeInTheDocument();
  expect(document.activeElement).toBe(body);
});
