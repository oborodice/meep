import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { THEME_KEY } from "./theme";
import ThemeSelect from "./ThemeSelect.svelte";

// 本物の theme.ts とブラウザの保存場所を使う(覚える・当てる処理は数行で、置き換えるより確か)
const select = page.getByRole("combobox", { name: "テーマ" });

function appliedTheme(): string | undefined {
  return document.documentElement.dataset.theme;
}

// ほかのタブで保存場所が変わった知らせを起こす(本物の知らせは、変えたタブ以外にだけ届くため)
function changedInAnotherTab(key: string | null) {
  dispatchEvent(new StorageEvent("storage", { key }));
}

// 前にダークを選んでいた状態にする(覚えたものと、画面に当てたもの)
function darkWasChosen() {
  localStorage.setItem(THEME_KEY, "dark");
  document.documentElement.dataset.theme = "dark";
}

describe("開いたとき", () => {
  it("覚えたテーマを選んでおく", async () => {
    localStorage.setItem(THEME_KEY, "dark");
    await render(ThemeSelect);
    await expect.element(select).toHaveValue("dark");
  });

  it("覚えていなければ、端末に合わせる", async () => {
    await render(ThemeSelect);
    await expect.element(select).toHaveValue("system");
  });
});

describe("選んだとき", () => {
  it("ライト・ダークは、覚えて画面に当てる", async () => {
    await render(ThemeSelect);
    await userEvent.selectOptions(select, "ダーク");
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
    expect(appliedTheme()).toBe("dark");
  });

  it("端末に合わせるは、覚えたものを消し、画面からも外す", async () => {
    darkWasChosen();
    await render(ThemeSelect);
    await userEvent.selectOptions(select, "自動");
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
    expect(appliedTheme()).toBeUndefined();
  });
});

describe("ほかのタブで選び直されたとき", () => {
  it("選び直して、画面に当てる", async () => {
    await render(ThemeSelect);
    localStorage.setItem(THEME_KEY, "light");
    changedInAnotherTab(THEME_KEY);
    await expect.element(select).toHaveValue("light");
    expect(appliedTheme()).toBe("light");
  });

  it("保存場所が全部消されたら、端末に合わせ直す(知らせのキーは null)", async () => {
    darkWasChosen();
    await render(ThemeSelect);
    localStorage.clear();
    changedInAnotherTab(null);
    await expect.element(select).toHaveValue("system");
    expect(appliedTheme()).toBeUndefined();
  });

  it("ほかのキーの知らせでは、何もしない", async () => {
    await render(ThemeSelect);
    localStorage.setItem(THEME_KEY, "light");
    changedInAnotherTab("other");
    await expect.element(select).toHaveValue("system");
    expect(appliedTheme()).toBeUndefined();
  });
});

it("どれを選んでも、幅が変わらない(右上の並びがずれないように)", async () => {
  await render(ThemeSelect);
  const widths = [];
  for (const choice of ["system", "light", "dark"]) {
    await userEvent.selectOptions(select, choice);
    widths.push(select.element().getBoundingClientRect().width);
  }
  expect(new Set(widths).size).toBe(1);
});

it.each(["system", "light", "dark"])("%s を選んでも、文字が欠けずに収まる", async (choice) => {
  await render(ThemeSelect);
  await userEvent.selectOptions(select, choice);
  const element = select.element();
  expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth);
});
