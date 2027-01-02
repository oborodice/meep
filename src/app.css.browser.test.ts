import { beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { userEvent } from "vitest/browser";
import { emulateMedia } from "./test/chromium";
import {
  contrastOver,
  contrastWithBackground,
  cssColor,
  VISION_DEFICIENCY_NAMES,
} from "./test/color";
import { DROP_OUTLINE } from "./lib/images/attach/drop.svelte";
import { animationsDone } from "./test/wait";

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

// :open を知らないブラウザのふりをする。CSS の :open を、どのブラウザも知らない名前に替える(テストが終わったら戻す)
function forgetOpenSelector(): void {
  for (const style of document.querySelectorAll("style")) {
    const css = style.textContent;
    style.textContent = css.replaceAll(":open", ":unknown-open");
    onTestFinished(() => {
      style.textContent = css;
    });
  }
}

// app.css で手直ししたテーマの色・選んだときの線を、画面に出る見た目で確かめる。
// アプリの色(アイコンの光の色)
const APP_COLOR = "rgb(37, 99, 235)";

describe.each(["light", "dark"])("%s のテーマ", (theme) => {
  it("主の色のボタン(「追加」「サインイン」等)は、アプリの色で塗り、文字を読める(比4.5以上)", async () => {
    document.documentElement.dataset.theme = theme;
    const button = added("button", "btn btn-primary");
    button.textContent = "追加";
    expect(getComputedStyle(button).backgroundColor).toBe(APP_COLOR);
    expect(await contrastWithBackground(button)).toBeGreaterThanOrEqual(4.5);
  });
});

describe.each(["light", "dark"])("%s のテーマの線の色", (theme) => {
  beforeEach(() => {
    document.documentElement.dataset.theme = theme;
  });

  // どちらのテーマでも、背景に溶けず、黒い線にも見えないように、文字の色から作る
  it("いつもの線(カード・区切りの線)は、文字の色の20%", () => {
    const box = added("div", "border border-line");
    expect(getComputedStyle(box).borderTopColor).toBe(
      cssColor("color-mix(in oklab, var(--color-base-content) 20%, transparent)"),
    );
  });
});

describe.each(["light", "dark"])("%s のテーマの、カード・書く欄を選んでいる間の枠", (theme) => {
  const strong = () => cssColor("color-mix(in oklab, var(--color-base-content) 60%, transparent)");

  // カード・書く欄と同じく、いつもの枠に足し、中の入力欄を選ぶ
  async function framed(className = "") {
    document.documentElement.dataset.theme = theme;
    const box = added("div", `border border-line selected-frame ${className}`);
    const input = box.appendChild(document.createElement("input"));
    return { box, select: () => userEvent.click(input) };
  }

  it("選んでいない間は、いつもの枠のまま(外側の線なし)", async () => {
    const { box } = await framed();
    expect(getComputedStyle(box).borderTopColor).not.toBe(strong());
    expect(getComputedStyle(box).boxShadow).toBe("none");
  });

  it("選んでいる間は、枠を文字の色の60%にし、外側に同じ色の線(1px)を足す。太さ・大きさ・位置は変えない", async () => {
    const { box, select } = await framed();
    const before = box.getBoundingClientRect().toJSON();
    await select();
    const style = getComputedStyle(box);
    expect(style.borderTopColor).toBe(strong());
    expect(style.borderTopWidth).toBe("1px");
    expect(style.boxShadow).toBe(`${strong()} 0px 0px 0px 1px`);
    expect(box.getBoundingClientRect().toJSON()).toEqual(before);
  });

  it("ファイルを持って来ている間の点線の囲みと、一緒に出る", async () => {
    const { box, select } = await framed(DROP_OUTLINE);
    await select();
    const style = getComputedStyle(box);
    expect(style.outlineStyle).toBe("dashed");
    expect(style.boxShadow).toBe(`${strong()} 0px 0px 0px 1px`);
  });
});

describe.each(["light", "dark"])("%s のテーマの、入力欄・選択欄の読みやすさ", (theme) => {
  beforeEach(() => {
    document.documentElement.dataset.theme = theme;
  });

  // 枠の線は、欄の背景(ページと同じ色)と比べる
  it.each(["input", "select"] as const)(
    "%s のいつもの枠は、選んでいる所の線と同じ60%で、背景との比が3以上(押せる所を見分けられるように)",
    (tag) => {
      const field = added(tag, tag);
      const style = getComputedStyle(field);
      expect(style.borderTopColor).toBe(
        cssColor("color-mix(in oklab, var(--color-base-content) 60%, transparent)"),
      );
      expect(contrastOver(style.borderTopColor, [style.backgroundColor])).toBeGreaterThanOrEqual(3);
    },
  );

  it.each(["input", "textarea"] as const)(
    "%s の案内の文字(placeholder)は、欄の背景との比が4.5以上",
    (tag) => {
      const field = added(tag, tag);
      expect(
        contrastOver(getComputedStyle(field, "::placeholder").color, [
          getComputedStyle(field).backgroundColor,
        ]),
      ).toBeGreaterThanOrEqual(4.5);
    },
  );
});

// 赤の知らせは、色の見分けにくい人にも読めるように、その見え方を再現しても比4.5以上にする
const SEEN_AS = [
  { name: "ふつうの見え方で", deficiency: undefined },
  ...VISION_DEFICIENCY_NAMES.map((deficiency) => ({
    name: `${deficiency} の見え方で`,
    deficiency,
  })),
];

describe.each(["light", "dark"])("%s のテーマの赤", (theme) => {
  beforeEach(() => {
    document.documentElement.dataset.theme = theme;
  });

  describe.each([
    ["カード・書く欄・知らせ", "bg-base-100"],
    ["小さい吹き出し", "bg-base-200"],
  ])("%sの背景の上の赤い文字", (_, background) => {
    it.each(SEEN_AS)("$name、比4.5以上", ({ deficiency }) => {
      const box = added("div", background);
      const text = box.appendChild(document.createElement("span"));
      text.className = "text-error";
      text.textContent = "送れていません";
      expect(
        contrastOver(
          getComputedStyle(text).color,
          [getComputedStyle(box).backgroundColor],
          deficiency,
        ),
      ).toBeGreaterThanOrEqual(4.5);
    });
  });

  it.each(SEEN_AS)(
    "赤いボタン(確かめの画面の「完全削除」等)の文字は、$name、比4.5以上",
    ({ deficiency }) => {
      const button = added("button", "btn btn-error");
      button.textContent = "完全削除";
      const style = getComputedStyle(button);
      expect(contrastOver(style.color, [style.backgroundColor], deficiency)).toBeGreaterThanOrEqual(
        4.5,
      );
    },
  );
});

describe.each(["light", "dark"])("%s のテーマで、入力欄・選択欄を選んだとき", (theme) => {
  beforeEach(() => {
    document.documentElement.dataset.theme = theme;
  });

  it.each(["input", "select", "textarea"] as const)(
    "%s は、外側の線を出さず、枠の線を文字の色そのものにする(いつもの枠より濃く、選んでいると分かるように)",
    async (tag) => {
      const field = added(tag, tag);
      // マウスで押す(script の focus() は、キーボードで来たときと同じ扱いになるため)
      await userEvent.click(field);
      const style = getComputedStyle(field);
      expect(style.outlineStyle).toBe("none");
      expect(style.borderTopColor).toBe(cssColor("var(--color-base-content)"));
    },
  );

  it.each([
    ["1行", "input"],
    ["複数行", "textarea"],
  ] as const)(
    "%sの入力欄は、外側に同じ色の線(1px)を足して2本分の太さに見せる。枠の太さ・大きさ・位置は変えない",
    async (_, tag) => {
      const field = added(tag, tag);
      const before = field.getBoundingClientRect().toJSON();
      await userEvent.click(field);
      const style = getComputedStyle(field);
      expect(style.borderTopWidth).toBe("1px");
      expect(style.boxShadow).toBe(`${style.borderTopColor} 0px 0px 0px 1px`);
      expect(field.getBoundingClientRect().toJSON()).toEqual(before);
    },
  );

  // 枠線を消した欄(カード・書く欄の中)は、囲んでいる枠のほうを濃く太くする。欄にも線を足すと、枠の内側にもう1つ枠が出る
  it("枠線のない複数行の入力欄には、外側の線を足さない", async () => {
    const field = added("textarea", "textarea textarea-ghost");
    await userEvent.click(field);
    expect(getComputedStyle(field).boxShadow).toBe("none");
  });

  it("アイコン等と入力欄を1つの枠に収めるラベルも、中の欄を選ぶと、外側に同じ色の線(1px)を足す", async () => {
    const label = added("label", "input");
    const field = label.appendChild(document.createElement("input"));
    await userEvent.click(field);
    const style = getComputedStyle(label);
    expect(style.boxShadow).toBe(`${style.borderTopColor} 0px 0px 0px 1px`);
  });

  // 選択欄は、キーボードで来たときの線があり、マウスで押すと一覧が開くため、濃くするだけにする
  it("選択欄には、外側の線を足さない", async () => {
    const select = added("select", "select");
    select.append(new Option("自動"));
    // マウスで開いて閉じる(開いている間は、選択が一覧の中にある)
    await userEvent.click(select);
    await userEvent.click(select);
    expect(document.activeElement).toBe(select);
    expect(getComputedStyle(select).boxShadow).not.toContain("0px 0px 0px 1px");
  });

  it("ハイコントラストの表示では、daisyUI の既定のまま(外側の線を消さない)", async () => {
    await emulateMedia([{ name: "forced-colors", value: "active" }]);
    const field = added("input", "input");
    await userEvent.click(field);
    expect(getComputedStyle(field).outlineStyle).not.toBe("none");
  });

  it("ハイコントラストの表示では、キーボードで選択欄の一覧を開いている間も、外側の線を消さない", async () => {
    await emulateMedia([{ name: "forced-colors", value: "active" }]);
    const before = added("button");
    const select = added("select", "select");
    select.append(new Option("自動"));
    before.focus();
    await userEvent.tab();
    await userEvent.keyboard(" ");
    select.focus();
    expect(select.matches(":open:focus-visible")).toBe(true);
    expect(getComputedStyle(select).outlineStyle).toBe("solid");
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
    before.textContent = "手前";
    const select = added("select", "select");
    select.append(new Option("自動"));
    // 前のテストでキーボードを使っていても、マウスを使っている状態から始める(選択欄を押すだけでは、そうならない)
    await userEvent.click(before);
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

  it("選択欄の一覧では、キーボードで来た行だけ、内側に線を出す(マウスで開いただけでは出さない)", async () => {
    const before = added("button");
    before.textContent = "手前";
    const select = added("select", "select");
    const [first, second] = [new Option("自動"), new Option("ライト")];
    select.append(first, second);
    // 前のテストでキーボードを使っていても、マウスを使っている状態から始める(上の、選択欄の線のテストと同じ)
    await userEvent.click(before);
    await userEvent.click(select);
    await expect.poll(() => document.activeElement).toBe(first);
    expect(getComputedStyle(first).outlineStyle).toBe("none");
    await userEvent.keyboard("{ArrowDown}");
    await expect.poll(() => document.activeElement).toBe(second);
    const style = getComputedStyle(second);
    expect(style.outlineStyle).toBe("solid");
    expect(style.outlineColor).toBe(cssColor("var(--color-base-content)"));
    expect(style.outlineOffset).toBe("-2px");
    expect(getComputedStyle(first).outlineStyle).toBe("none");
    // キーボードで開き直すと、選んである行に、初めから出す
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.activeElement).toBe(select);
    await userEvent.keyboard(" ");
    await expect.poll(() => document.activeElement).toBe(first);
    expect(getComputedStyle(first).outlineStyle).toBe("solid");
  });

  it("選択欄は、:open を知らない古いブラウザでも、キーボードで来たときに外側の線を出す", async () => {
    forgetOpenSelector();
    const before = added("button");
    const select = added("select", "select");
    select.append(new Option("自動"));
    before.focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(select);
    expect(getComputedStyle(select).outlineStyle).toBe("solid");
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

  it("枠を付けた既定の色の文字のボタンは、枠も外側の線と同じ色にする(マウスで押したときは、いつもの枠のまま)", async () => {
    document.documentElement.dataset.theme = theme;
    const start = added("button");
    const button = added("button", "btn button-frame");
    button.textContent = "元に戻す";
    await userEvent.click(button);
    await animationsDone(button);
    expect(getComputedStyle(button).borderTopColor).toBe(
      cssColor("color-mix(in oklab, var(--color-base-content) 60%, transparent)"),
    );
    start.focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(button);
    await animationsDone(button);
    const style = getComputedStyle(button);
    expect(style.outlineStyle).toBe("solid");
    expect(style.borderTopColor).toBe(style.outlineColor);
  });

  it.each(["h1", "p"] as const)(
    "アプリが選ぶ見出し・空の文言(%s。tabindex=-1)も、daisyUI のボタンと同じ色の線を出す(ブラウザの既定の青にしない)",
    async (tag) => {
      document.documentElement.dataset.theme = theme;
      const btn = added("button", "btn");
      const target = added(tag);
      target.tabIndex = -1;
      target.textContent = "見出し";
      // キーボードで操作した後に、アプリが選ぶ
      btn.focus();
      await userEvent.keyboard("{Shift}");
      target.focus();
      expect(target.matches(":focus-visible")).toBe(true);
      const { outlineStyle, outlineWidth, outlineColor } = getComputedStyle(target);
      expect(outlineStyle).toBe("solid");
      expect(outlineWidth).toBe("2px");
      btn.focus({ focusVisible: true } as FocusOptions);
      expect(outlineColor).toBe(getComputedStyle(btn).outlineColor);
    },
  );

  it.each(["a", "button"] as const)(
    "サイドバーの一覧の行(%s)にも、行の内側に線を出す(daisyUI の薄い背景だけでは、どこにいるか分からないため)",
    async (tag) => {
      document.documentElement.dataset.theme = theme;
      const start = added("button");
      const menu = added("ul", "menu");
      const inMenu = menu
        .appendChild(document.createElement("li"))
        .appendChild(document.createElement(tag));
      inMenu.textContent = "行";
      if (inMenu instanceof HTMLAnchorElement) inMenu.href = "#";
      start.focus();
      await userEvent.tab();
      expect(document.activeElement).toBe(inMenu);
      const style = getComputedStyle(inMenu);
      expect(style.outlineStyle).toBe("solid");
      expect(style.outlineColor).toBe(cssColor("var(--color-base-content)"));
      expect(style.outlineOffset).toBe("-2px");
    },
  );
});

describe.each(["light", "dark"])("%s のテーマで、枠のないボタンにマウスを乗せたとき", (theme) => {
  it("平たいまま(枠線・影なし)、文字の色を薄く(10%)重ねるだけにする(daisyUI の既定は、枠線と影で浮き上がる)", async () => {
    document.documentElement.dataset.theme = theme;
    const button = added("button", "btn btn-ghost btn-square btn-sm");
    button.textContent = "×";
    await userEvent.hover(button);
    const style = getComputedStyle(button);
    // 色は少しずつ変わるため、変わり終わるのを待つ
    await expect
      .poll(() => style.backgroundColor)
      .toBe(cssColor("color-mix(in oklab, var(--color-base-content) 10%, transparent)"));
    expect(style.borderTopColor).toBe("rgba(0, 0, 0, 0)");
    // 影は、透明で大きさのないものだけ
    await expect
      .poll(() => style.boxShadow)
      .toBe("rgba(0, 0, 0, 0) 0px 0px 0px 0px inset, rgba(0, 0, 0, 0) 0px 0px 0px 0px");
  });
});

describe("文字の大きさ", () => {
  it.each([
    ["1行の入力欄", "input", "input"],
    ["小さい1行の入力欄", "input", "input input-sm"],
    ["複数行の入力欄", "textarea", "textarea"],
    ["枠のない複数行の入力欄(カード)", "textarea", "textarea textarea-ghost"],
  ] as const)(
    "%sは16px(iPhone の Safari が、選んだときに画面を拡大しないように)",
    (_, tag, className) => {
      expect(getComputedStyle(added(tag, className)).fontSize).toBe("16px");
    },
  );

  it.each([
    ["ふつう", "btn btn-sm"],
    ["主の色", "btn btn-primary btn-sm"],
    ["枠なし", "btn btn-ghost btn-sm"],
  ])("文字のある小さいボタン(%s)は14px", (_, className) => {
    expect(getComputedStyle(added("button", className)).fontSize).toBe("14px");
  });

  it.each([
    ["枠のない四角", "btn btn-ghost btn-square btn-sm"],
    ["丸", "btn btn-circle btn-xs"],
  ])("アイコンだけのボタン(%s)は、daisyUI の既定のまま", (_, className) => {
    expect(getComputedStyle(added("button", className)).fontSize).not.toBe("14px");
  });
});

describe("待っている間の回る印", () => {
  it("動きを減らす設定の端末では、止めた弧にする(daisyUI の既定はゆっくり回り、弧が点から伸びるため、短い待ちでは点しか見えない)", async () => {
    await emulateMedia([{ name: "prefers-reduced-motion", value: "reduce" }]);
    const mask = getComputedStyle(added("span", "loading loading-spinner")).maskImage;
    expect(mask).toContain("stroke-dasharray='42 150'");
    expect(mask).not.toContain("animate");
  });

  it("動きを減らさない端末では、daisyUI の既定のまま回す", () => {
    const mask = getComputedStyle(added("span", "loading loading-spinner")).maskImage;
    expect(mask).toContain("animateTransform");
  });
});
