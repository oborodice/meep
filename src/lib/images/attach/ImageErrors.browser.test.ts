import { expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import ImageErrors from "./ImageErrors.svelte";

const alert = page.getByRole("alert");

it("知らせがなければ、何も出さない", async () => {
  await render(ImageErrors, { errors: [] });
  await expect.element(alert).not.toBeInTheDocument();
});

it("知らせを、1件ずつ並べて伝える。なくなったら隠す", async () => {
  const errors = ["a.heic: 読めない画像です", "b.heic: 読めない画像です"];
  const { rerender } = await render(ImageErrors, { errors });
  await expect.element(alert).toBeInTheDocument();
  expect(
    alert
      .getByRole("listitem")
      .elements()
      .map(({ textContent }) => textContent),
  ).toEqual(errors);

  await rerender({ errors: [] });
  await expect.element(alert).not.toBeInTheDocument();
});
