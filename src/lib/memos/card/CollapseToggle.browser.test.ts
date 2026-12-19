import { expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Collapsible } from "./collapsible.svelte";
import CollapseToggle from "./CollapseToggle.svelte";
import { tooltipText } from "../../../test/tooltip";

// 長いか・開いているかは、本物の Collapsible の値を直接変えて決める(測る処理は collapsible のテストで確かめている)

const button = page.getByRole("button");

function collapsible(long: boolean, expanded = false): Collapsible {
  const c = new Collapsible();
  c.long = long;
  c.expanded = expanded;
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
  c.expanded = true;
  await expect.element(button).toHaveAccessibleName("「買い物」を折りたたむ");
  // 名前で押すと何が起きるかを伝えるため、開いているかは別に伝えない(二重に伝えると紛らわしい)
  expect(button.element().hasAttribute("aria-expanded")).toBe(false);
});

it("吹き出しの名前は、たたんでいる間は「全て表示」、開いている間は「折りたたむ」", async () => {
  const c = collapsible(true);
  await render(CollapseToggle, { collapsible: c, card: () => card, name: NAME });
  expect(await tooltipText(button)).toBe("全て表示");
  c.expanded = true;
  expect(await tooltipText(button)).toBe("折りたたむ");
});

it("山形は、たたんでいる間は下向き、開いている間は上向き(向きで、押すと何が起きるかを示す)", async () => {
  const c = collapsible(true);
  await render(CollapseToggle, { collapsible: c, card: () => card, name: NAME });
  const chevron = () => getComputedStyle(button.element().querySelector("svg")!).rotate;
  expect(chevron()).toBe("none");
  c.expanded = true;
  await expect.poll(chevron).toBe("180deg");
});

it("押すと、カードを渡して切り替える", async () => {
  const c = collapsible(true);
  const toggle = vi.spyOn(c, "toggle").mockImplementation(() => {});
  await render(CollapseToggle, { collapsible: c, card: () => card, name: NAME });
  await userEvent.click(button);
  expect(toggle).toHaveBeenCalledExactlyOnceWith(card);
});

it("渡したクラスを付ける(置く場所ごとの見た目)", async () => {
  await render(CollapseToggle, {
    collapsible: collapsible(true),
    card: () => card,
    name: NAME,
    class: "ml-auto",
  });
  await expect.element(button).toHaveClass("ml-auto");
});

it("選んでいる間に、ほかの端末・タブで本文が短くなってボタンが消えるなら、カードの本文を選ぶ", async () => {
  const card = document.body.appendChild(document.createElement("article"));
  onTestFinished(() => card.remove());
  const body = card.appendChild(document.createElement("textarea"));
  const c = collapsible(true);
  await render(CollapseToggle, {
    target: card,
    props: { collapsible: c, card: () => card, name: NAME },
  });
  (button.element() as HTMLElement).focus();
  c.long = false;
  await expect.element(button).not.toBeInTheDocument();
  expect(document.activeElement).toBe(body);
});
