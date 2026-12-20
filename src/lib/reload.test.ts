import { expect, it, vi } from "vitest";
import { reloadPage } from "./reload";

it("画面を読み込み直す", () => {
  const reload = vi.fn();
  vi.stubGlobal("location", { reload });
  reloadPage();
  expect(reload).toHaveBeenCalledOnce();
});
