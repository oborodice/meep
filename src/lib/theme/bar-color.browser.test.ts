import { beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { applyBarColor } from "./bar-color";
import { THEME_BACKGROUNDS } from "./backgrounds";
import { emulateMedia } from "../../test/chromium";
import { screenColor } from "../../test/color";

// index.html と同じく、テーマごとの theme-color を、端末の設定(media)で選ぶ形で置く(テストが終わったら外す)
beforeEach(() => {
  for (const theme of ["light", "dark"] as const) {
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.content = THEME_BACKGROUNDS[theme];
    meta.media = `(prefers-color-scheme: ${theme})`;
    document.head.append(meta);
    onTestFinished(() => meta.remove());
  }
});

// 端末のバーに出る色。ブラウザと同じく、条件(media)に合う初めの theme-color を使う
function barColor(): string {
  const metas = document.head.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
  const used = [...metas].find((meta) => !meta.media || matchMedia(meta.media).matches);
  if (!used) throw new Error("No theme-color applies");
  return screenColor(used.content);
}

// 画面の背景の色(daisyUI はページ全体を base-100 で塗る)
function pageBackground(): string {
  return screenColor(getComputedStyle(document.documentElement).backgroundColor);
}

async function deviceIs(scheme: "light" | "dark") {
  await emulateMedia([{ name: "prefers-color-scheme", value: scheme }]);
}

describe.each(["light", "dark"] as const)("端末の設定が %s のとき", (device) => {
  it("自動なら、端末に合わせた画面の背景と同じ色", async () => {
    await deviceIs(device);
    applyBarColor("system");
    expect(barColor()).toBe(pageBackground());
  });

  it.each(["light", "dark"] as const)(
    "%s を選んだら、そのテーマの画面の背景と同じ色",
    async (choice) => {
      await deviceIs(device);
      document.documentElement.dataset.theme = choice;
      applyBarColor(choice);
      expect(barColor()).toBe(pageBackground());
    },
  );
});

it("選び直すたびに、選んだテーマの色に替わる", async () => {
  await deviceIs("light");
  applyBarColor("dark");
  applyBarColor("light");
  expect(barColor()).toBe(screenColor(THEME_BACKGROUNDS.light));
});

it("自動に戻したら、端末の設定に合わせた色に戻る", async () => {
  await deviceIs("dark");
  applyBarColor("light");
  applyBarColor("system");
  expect(barColor()).toBe(screenColor(THEME_BACKGROUNDS.dark));
});
