import { expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import ImageErrors from "./ImageErrors.svelte";
import { leadingWarning } from "../../../test/warning";
import { openDialog } from "../../../test/open-dialog";

const alert = page.getByRole("alert");

it("知らせがなければ、何も出さないが、読み上げの囲みは置いておく(囲みごと出すと、読まれないことがあるため)", async () => {
  await render(ImageErrors, { errors: [] });
  await expect.element(alert).toBeInTheDocument();
  await expect.element(alert).toBeEmptyDOMElement();
});

it("知らせを、1件ずつ文の前に注意の印を付けて並べる。なくなったら隠す", async () => {
  const errors = [
    "a.heic: 対応していない形式か、壊れたファイルです。",
    "b.heic: 対応していない形式か、壊れたファイルです。",
  ];
  const { rerender } = await render(ImageErrors, { errors });
  await expect.element(alert).toBeInTheDocument();
  expect(
    alert
      .getByRole("listitem")
      .elements()
      .map(({ textContent }) => textContent),
  ).toEqual(errors);
  for (const item of alert.getByRole("listitem").elements()) {
    expect(leadingWarning(item)).not.toBeNull();
  }

  await rerender({ errors: [] });
  await expect.element(alert).toBeEmptyDOMElement();
});

it("モーダルの dialog が開いている間に増えた知らせは、閉じたときに、前からの分と一緒に入れ直して読ませる(後ろの知らせは、読み上げに出ないため)", async () => {
  const { rerender } = await render(ImageErrors, { errors: ["a.heic: 壊れたファイルです。"] });
  const dialog = openDialog();
  const errors = ["a.heic: 壊れたファイルです。", "b.heic: 壊れたファイルです。"];
  await rerender({ errors });
  const items = alert.getByRole("listitem");
  await expect.element(items.nth(1)).toBeInTheDocument();
  const before = items.elements();
  dialog.close();
  await expect.poll(() => items.elements().some((item) => before.includes(item))).toBe(false);
  expect(items.elements().map(({ textContent }) => textContent)).toEqual(errors);
});

it("止めた所(狭い画面でメニューを引き出した間の中身)で出た知らせは、また使えるようになったときに入れ直して読ませる", async () => {
  const { container, rerender } = await render(ImageErrors, { errors: [] });
  container.inert = true;
  await rerender({ errors: ["a.heic: 壊れたファイルです。"] });
  const item = () => container.querySelector("li");
  const before = item();
  expect(before).not.toBeNull();
  container.inert = false;
  await expect.poll(item).not.toBe(before);
  expect(item()).toHaveTextContent("a.heic: 壊れたファイルです。");
});

it("前の知らせが消えても増えても、変わらない知らせは作り直さない(また読ませないように)。同じ文も並べる", async () => {
  const { container, rerender } = await render(ImageErrors, { errors: ["前", "同じ", "同じ"] });
  const last = [...container.querySelectorAll("li")].slice(1);
  await rerender({ errors: ["同じ", "同じ"] });
  expect([...container.querySelectorAll("li")]).toEqual(last);
  await rerender({ errors: ["新しい前", "同じ", "同じ", "新しい後"] });
  expect([...container.querySelectorAll("li")].slice(1, 3)).toEqual(last);
  expect(last.every((line) => line.isConnected)).toBe(true);
});
