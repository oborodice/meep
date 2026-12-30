import { createRawSnippet } from "svelte";
import { expect, it } from "vitest";
import { render } from "vitest-browser-svelte";
import ErrorLine from "./ErrorLine.svelte";
import { isErrorColor } from "../../test/color";
import { leadingWarning } from "../../test/warning";

const children = createRawSnippet(() => ({ render: () => "<b>知らせ</b>" }));

it("文の前に注意の印を置き、文と横に並べて、赤の小さい字で出す", async () => {
  const { container } = await render(ErrorLine, { children, id: "e" });
  const line = container.firstElementChild!;
  expect(line.tagName).toBe("P");
  expect(line.id).toBe("e");
  expect(leadingWarning(line)).not.toBeNull();
  expect(line.lastElementChild!.textContent).toBe("知らせ");
  expect(await isErrorColor(line)).toBe(true);
  expect(getComputedStyle(line).display).toBe("flex");
});

it("並べて出すときは、li にする", async () => {
  const { container } = await render(ErrorLine, { children, tag: "li" });
  expect(container.firstElementChild!.tagName).toBe("LI");
});

it("空白のない長い名前が入っていても、狭い画面ではみ出さない", async () => {
  const long = createRawSnippet(() => ({ render: () => `<b>${"W".repeat(40)}</b>` }));
  const { container } = await render(ErrorLine, { children: long });
  container.style.width = "240px";
  const line = container.firstElementChild!;
  expect(line.scrollWidth).toBeLessThanOrEqual(line.clientWidth);
});
