import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyBarColor } from "./bar-color";
import { THEME_KEY, applyTheme, followThemeElsewhere, readTheme, saveTheme } from "./theme";

// 端末のバーの色は、bar-color.browser.test.ts で確かめる。ここでは渡すことだけを見る
vi.mock("./bar-color");

// Node.js には localStorage と <html> がないため、使う分だけの代わりを置く
let stored: Map<string, string>;
let dataset: DOMStringMap;

beforeEach(() => {
  stored = new Map();
  dataset = {};
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  });
  vi.stubGlobal("document", { documentElement: { dataset } });
});

describe("readTheme", () => {
  it("何も覚えていなければ、端末に合わせる", () => {
    expect(readTheme()).toBe("system");
  });

  it.each(["light", "dark"] as const)("%s を覚えていれば、それを返す", (choice) => {
    stored.set(THEME_KEY, choice);
    expect(readTheme()).toBe(choice);
  });

  it("保存場所を読めなければ(ブラウザの設定で禁じている等)、端末に合わせる", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new DOMException("Access is denied", "SecurityError");
      },
    });
    expect(readTheme()).toBe("system");
  });

  it("知らない値を覚えていれば、端末に合わせる", () => {
    stored.set(THEME_KEY, "blue");
    expect(readTheme()).toBe("system");
  });
});

describe("applyTheme", () => {
  it("ライト・ダークは、<html> の data-theme に当てる", () => {
    applyTheme("dark");
    expect(dataset.theme).toBe("dark");
  });

  it("端末に合わせるときは、data-theme を外す", () => {
    dataset.theme = "dark";
    applyTheme("system");
    expect(dataset).not.toHaveProperty("theme");
  });

  it.each(["light", "dark", "system"] as const)("%s を、端末のバーの色にも当てる", (choice) => {
    applyTheme(choice);
    expect(applyBarColor).toHaveBeenCalledWith(choice);
  });

  it("端末には覚えない(ほかのタブで選ばれたときにも使うため)", () => {
    applyTheme("dark");
    expect(stored.size).toBe(0);
  });
});

describe("followThemeElsewhere(ほかのタブで選び直されたとき)", () => {
  it("テーマのキーの知らせなら、覚えたテーマを当てる", () => {
    stored.set(THEME_KEY, "light");
    followThemeElsewhere({ key: THEME_KEY });
    expect(dataset.theme).toBe("light");
  });

  it("保存場所が全部消されたら(知らせのキーは null)、端末に合わせ直す", () => {
    dataset.theme = "dark";
    followThemeElsewhere({ key: null });
    expect(dataset.theme).toBeUndefined();
  });

  it("ほかのキーの知らせでは、何もしない", () => {
    stored.set(THEME_KEY, "light");
    followThemeElsewhere({ key: "other" });
    expect(dataset.theme).toBeUndefined();
  });
});

describe("saveTheme", () => {
  it("ライト・ダークは、端末に覚えて画面に当てる", () => {
    saveTheme("light");
    expect(stored.get(THEME_KEY)).toBe("light");
    expect(dataset.theme).toBe("light");
  });

  it("端末に合わせるときは、覚えた値を消して data-theme を外す", () => {
    saveTheme("dark");
    saveTheme("system");
    expect(stored.has(THEME_KEY)).toBe(false);
    expect(dataset).not.toHaveProperty("theme");
  });

  it.each(["light", "system"] as const)(
    "保存場所に書けなくても(ブラウザの設定で禁じている等)、%s を画面に当てる",
    (choice) => {
      dataset.theme = "dark";
      const denied = () => {
        throw new DOMException("Access is denied", "SecurityError");
      };
      vi.stubGlobal("localStorage", { setItem: denied, removeItem: denied });
      saveTheme(choice);
      expect(dataset.theme).toBe(choice === "system" ? undefined : choice);
    },
  );
});
