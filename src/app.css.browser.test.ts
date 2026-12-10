import { beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { cdp, userEvent } from "vitest/browser";
import { contrastWithBackground } from "./test/color";

// 画面に要素を足す(テストが終わったら外す)
function added<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
): HTMLElementTagNameMap[K] {
  const element = document.body.appendChild(document.createElement(tag));
  element.className = className;
  onTestFinished(() => element.remove());
  return element;
}

// CSS の色の書き方を、画面に出る色(getComputedStyle の書き方)にする
function colorOf(css: string): string {
  const probe = document.body.appendChild(document.createElement("div"));
  try {
    probe.style.color = css;
    return getComputedStyle(probe).color;
  } finally {
    probe.remove();
  }
}

type ChromiumSession = { send(method: string, params: Record<string, unknown>): Promise<unknown> };

// app.css で手直ししたテーマの色・選んだときの線を、画面に出る見た目で確かめる。
// アプリの色(vite.config.ts の THEME_COLOR。アイコン・スマホの上部のバーの色)
const APP_COLOR = "rgb(37, 99, 235)";

describe.each(["light", "dark"])("%s のテーマ", (theme) => {
  it("主の色のボタン(「追加」「ログイン」等)は、アプリの色で塗り、文字を読める(比4.5以上)", async () => {
    document.documentElement.dataset.theme = theme;
    const button = added("button", "btn btn-primary");
    button.textContent = "追加";
    expect(getComputedStyle(button).backgroundColor).toBe(APP_COLOR);
    expect(await contrastWithBackground(button)).toBeGreaterThanOrEqual(4.5);
  });
});

describe.each(["light", "dark"])("%s のテーマで、入力欄・選択欄を選んだとき", (theme) => {
  beforeEach(() => {
    document.documentElement.dataset.theme = theme;
  });

  it.each(["input", "select", "textarea"] as const)(
    "%s は、外側の線を出さず、枠の線を少し濃くする(書く欄の枠に合わせる)",
    async (tag) => {
      const field = added(tag, tag);
      // マウスで押す(script の focus() は、キーボードで来たときと同じ扱いになるため)
      await userEvent.click(field);
      const style = getComputedStyle(field);
      expect(style.outlineStyle).toBe("none");
      // 書く欄の選んだときの枠(border-base-content/40)と同じ色
      expect(style.borderTopColor).toBe(
        colorOf("color-mix(in oklab, var(--color-base-content) 40%, transparent)"),
      );
    },
  );

  it("ハイコントラストの表示では、daisyUI の既定のまま(外側の線を消さない)", async () => {
    const session = cdp() as unknown as ChromiumSession;
    await session.send("Emulation.setEmulatedMedia", {
      features: [{ name: "forced-colors", value: "active" }],
    });
    onTestFinished(async () => {
      await session.send("Emulation.setEmulatedMedia", { features: [] });
    });
    const field = added("input", "input");
    await userEvent.click(field);
    expect(getComputedStyle(field).outlineStyle).not.toBe("none");
  });

  it("選択欄は、一覧を開いている間も、外側の線を出さない", async () => {
    const select = added("select", "select");
    select.append(new Option("自動"), new Option("ライト"));
    await userEvent.click(select);
    expect(select.matches(":open")).toBe(true);
    expect(getComputedStyle(select).outlineStyle).toBe("none");
  });

  it("選択欄は、キーボードで来たときだけ、外側の線を出す(どこにいるかが分かるように)", async () => {
    const before = added("button");
    const select = added("select", "select");
    select.append(new Option("自動"));
    // マウスで開いて閉じる(Esc で閉じると、キーボードを使ったことになるため)
    await userEvent.click(select);
    await userEvent.click(select);
    expect(select.matches(":open")).toBe(false);
    expect(document.activeElement).toBe(select);
    expect(getComputedStyle(select).outlineStyle).toBe("none");
    // 手前のボタンから、Tab で選択欄に移る
    before.focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(select);
    expect(getComputedStyle(select).outlineStyle).toBe("solid");
    // キーボードで一覧を開いた間は、出さない(マウスで開いたときと同じ)。
    // 開くと、選択が一覧の中へ移ることも、選択欄に残ることもあるため、選択欄に戻して確かめる
    await userEvent.keyboard(" ");
    select.focus();
    expect(select.matches(":open:focus-visible")).toBe(true);
    expect(getComputedStyle(select).outlineStyle).toBe("none");
  });
});

describe.each(["light", "dark"])("%s のテーマで、キーボードでボタンに来たとき", (theme) => {
  it("daisyUI のボタンでないボタン(画像を大きく見る等)も、daisyUI のボタンと同じ色の線を出す(ブラウザの既定の青にしない)", async () => {
    document.documentElement.dataset.theme = theme;
    const start = added("button");
    const plain = added("button");
    const btn = added("button", "btn");
    start.focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(plain);
    const plainOutline = getComputedStyle(plain);
    expect(plainOutline.outlineStyle).toBe("solid");
    const plainColor = plainOutline.outlineColor;
    await userEvent.tab();
    expect(document.activeElement).toBe(btn);
    expect(plainColor).toBe(getComputedStyle(btn).outlineColor);
  });

  it("サイドバーの一覧(menu)の中のボタンには、線を出さない(daisyUI が、背景を薄く塗って示すため)", async () => {
    document.documentElement.dataset.theme = theme;
    const start = added("button");
    const menu = added("ul", "menu");
    const inMenu = menu
      .appendChild(document.createElement("li"))
      .appendChild(document.createElement("button"));
    start.focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(inMenu);
    expect(getComputedStyle(inMenu).outlineStyle).toBe("none");
  });
});
