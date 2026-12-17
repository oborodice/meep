import { expect, it, vi } from "vitest";
import { hasFinePointer } from "./pointer";

it.each([true, false])("主な入力が細かく指せる(pointer: fine)かを返す(%s)", (fine) => {
  const matchMedia = vi.fn((query: string) => ({ matches: query === "(pointer: fine)" && fine }));
  vi.stubGlobal("matchMedia", matchMedia);
  expect(hasFinePointer()).toBe(fine);
  expect(matchMedia).toHaveBeenCalledExactlyOnceWith("(pointer: fine)");
});
