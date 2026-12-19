import { expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import ImageErrors from "./ImageErrors.svelte";
import { leadingWarning } from "../../../test/warning";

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
