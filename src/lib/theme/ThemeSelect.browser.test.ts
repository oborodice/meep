import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { THEME_KEY } from "./theme";
import ThemeSelect from "./ThemeSelect.svelte";
import { quietPeriod } from "../../test/wait";
import { emulateTouchScreen, touchSize } from "../../test/touch";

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

describe("高さ", () => {
  const height = () => select.element().getBoundingClientRect().height;

  it("指で触る端末(スマホ)では、指で押す高さにする", async () => {
    await emulateTouchScreen();
    await render(ThemeSelect);
    expect(height()).toBe(touchSize());
  });

  it("マウスが主の端末(PC)では、低いまま", async () => {
    await render(ThemeSelect);
    expect(height()).toBeLessThan(touchSize());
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

// 画面に当てるのは App(theme.ts の followThemeElsewhere)。選択欄は、表示を合わせるだけ
describe("ほかのタブで選び直されたとき", () => {
  it("選択欄の表示を合わせ、画面には当てない", async () => {
    await render(ThemeSelect);
    localStorage.setItem(THEME_KEY, "light");
    changedInAnotherTab(THEME_KEY);
    await expect.element(select).toHaveValue("light");
    expect(appliedTheme()).toBeUndefined();
  });

  it("保存場所が全部消されたら、端末に合わせる表示に戻す(知らせのキーは null)", async () => {
    localStorage.setItem(THEME_KEY, "dark");
    await render(ThemeSelect);
    localStorage.clear();
    changedInAnotherTab(null);
    await expect.element(select).toHaveValue("system");
  });

  it("ほかのキーの知らせでは、何もしない", async () => {
    await render(ThemeSelect);
    localStorage.setItem(THEME_KEY, "light");
    changedInAnotherTab("other");
    await expect.element(select).toHaveValue("system");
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

describe("「テーマ」の文字を押したとき", () => {
  // 一覧が開いているか
  function isOpen(): boolean {
    return select.element().matches(":open");
  }

  // 選択欄の左にある「テーマ」の文字を押す
  async function clickLabel() {
    const label = select.element().closest("label")!;
    await userEvent.click(page.elementLocator(label), {
      position: { x: 5, y: label.getBoundingClientRect().height / 2 },
    });
  }

  it("一覧を開き、もう一度押すと閉じる", async () => {
    await render(ThemeSelect);
    await clickLabel();
    await expect.poll(isOpen).toBe(true);
    await clickLabel();
    await expect.poll(isOpen).toBe(false);
    // 閉じた後にまた開き直していないことを、少し待ってから確かめる
    await quietPeriod();
    expect(isOpen()).toBe(false);
  });

  it("開いた一覧で選べる(一覧の中を押したときは、閉じる・開く処理を挟まない)", async () => {
    await render(ThemeSelect);
    await clickLabel();
    await expect.poll(isOpen).toBe(true);
    await page.getByRole("option", { name: "ダーク" }).click();
    await expect.element(select).toHaveValue("dark");
    await expect.poll(isOpen).toBe(false);
  });

  it("選択欄そのものは、押すと開き、もう一度押すと閉じる(ブラウザに任せたまま)", async () => {
    await render(ThemeSelect);
    await select.click();
    await expect.poll(isOpen).toBe(true);
    await select.click();
    await expect.poll(isOpen).toBe(false);
  });

  it("閉じた後にもう一度押すと、また開く", async () => {
    await render(ThemeSelect);
    await clickLabel();
    await clickLabel();
    await expect.poll(isOpen).toBe(false);
    await clickLabel();
    await expect.poll(isOpen).toBe(true);
  });
});

it("選択欄の文字は、「テーマ」の文字と同じ14px", async () => {
  await render(ThemeSelect);
  const label = select.element().closest("label")!;
  expect(getComputedStyle(label).fontSize).toBe("14px");
  expect(getComputedStyle(select.element()).fontSize).toBe("14px");
});
