import { expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Collapsible } from "./collapsible.svelte";
import CollapseToggle from "./CollapseToggle.svelte";

// 長いか・開いているかは、本物の Collapsible の値を直接変えて決める(測る処理は collapsible のテストで確かめている)

const button = page.getByRole("button");

function collapsible(long: boolean, expanded = false): Collapsible {
  const c = new Collapsible();
  c.long = long;
  c.expanded = expanded;
  return c;
}

const card = document.createElement("article");

it("長くなければ出さない", async () => {
  await render(CollapseToggle, { collapsible: collapsible(false), card: () => card });
  await expect.element(button).not.toBeInTheDocument();
});

it("たたんでいる間は「すべて表示」、開いている間は「たたむ」で、開いているかを読み上げに伝える", async () => {
  const c = collapsible(true);
  await render(CollapseToggle, { collapsible: c, card: () => card });
  await expect.element(button).toHaveTextContent("すべて表示");
  await expect.element(button).toHaveAttribute("aria-expanded", "false");
  c.expanded = true;
  await expect.element(button).toHaveTextContent("たたむ");
  await expect.element(button).toHaveAttribute("aria-expanded", "true");
});

it("押すと、カードを渡して切り替える", async () => {
  const c = collapsible(true);
  const toggle = vi.spyOn(c, "toggle").mockImplementation(() => {});
  await render(CollapseToggle, { collapsible: c, card: () => card });
  await userEvent.click(button);
  expect(toggle).toHaveBeenCalledExactlyOnceWith(card);
});

it("渡したクラスを付ける(置く場所ごとの見た目)", async () => {
  await render(CollapseToggle, {
    collapsible: collapsible(true),
    card: () => card,
    class: "ml-auto",
  });
  await expect.element(button).toHaveClass("ml-auto");
});
