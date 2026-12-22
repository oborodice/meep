import { beforeEach, expect, it, vi } from "vitest";
import { THEME_KEY } from "./theme";

// 端末のバーの色は、bar-color.browser.test.ts で確かめる(<head> がないため)
vi.mock("./bar-color");

// Node.js には localStorage と <html> がないため、使う分だけの代わりを置く
let stored: Map<string, string>;
let dataset: DOMStringMap;

beforeEach(() => {
  stored = new Map();
  dataset = {};
  vi.stubGlobal("localStorage", { getItem: (key: string) => stored.get(key) ?? null });
  vi.stubGlobal("document", { documentElement: { dataset } });
  // 読み込むときに動くため、テストごとに読み込み直す
  vi.resetModules();
});

it("覚えているテーマを、読み込んだときに当てる", async () => {
  stored.set(THEME_KEY, "dark");
  await import("./apply-before-render");
  expect(dataset.theme).toBe("dark");
});

it("端末の保存場所を読めなくても、エラーにせず、端末に合わせた色のまま開く", async () => {
  vi.stubGlobal("localStorage", {
    getItem: () => {
      throw new Error("SecurityError");
    },
  });
  await import("./apply-before-render");
  expect(dataset).not.toHaveProperty("theme");
});
