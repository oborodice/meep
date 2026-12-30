import { createRawSnippet } from "svelte";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { allowFocusLoss } from "../../test/focus-guard";
import { pressArea } from "../../test/press-area";
import { focusStandIn } from "../../test/stand-in";
import { setBrowserTextSize } from "../../test/text-size";
import { setViewport } from "../../test/viewport";
import { emulateTouchScreen, touchSize } from "../../test/touch";
import { tooltipText } from "../../test/tooltip";
import { animationsDone } from "../../test/wait";
import ClosableNotice from "./ClosableNotice.svelte";

const closeButton = page.getByRole("button", { name: "閉じる" });

async function show({ text = "知らせ", covered = false } = {}) {
  const onclose = vi.fn();
  const children = createRawSnippet(() => ({ render: () => `<span>${text}</span>` }));
  const { container } = await render(ClosableNotice, { covered, onclose, children });
  return { onclose, container };
}

// 選べる見出し。選ぶと画面が動くほど下に置く
function headingFarBelow(): HTMLElement {
  const heading = document.body.appendChild(document.createElement("h1"));
  heading.textContent = "全てのメモ";
  heading.tabIndex = -1;
  heading.style.marginTop = "3000px";
  onTestFinished(() => heading.remove());
  return heading;
}

it("中身を出し、「閉じる」をマウスで押したら知らせる。選んでいた所からは離れない(続けて打てるように)", async () => {
  const { onclose } = await show();
  headingFarBelow();
  await expect.element(page.getByText("知らせ")).toBeVisible();
  const elsewhere = focusStandIn();
  await userEvent.click(closeButton);
  expect(onclose).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(elsewhere);
});

it("「閉じる」をキーで押したら、画面の見出しを選び(押したボタンは消えるため)、一覧は動かさない", async () => {
  const { onclose } = await show();
  const heading = headingFarBelow();
  closeButton.element().focus();
  await userEvent.keyboard("{Enter}");
  expect(onclose).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(heading);
  expect(scrollY).toBe(0);
});

it("「閉じる」は文字を出さずにアイコンで出し、マウスを重ねたら名前を出す(絵だけでは、カードの「×」(削除)と紛れるため)", async () => {
  await show();
  await expect.element(closeButton).toHaveTextContent("");
  expect(await tooltipText(closeButton)).toBe("閉じる");
});

it("「閉じる」は、指で触る端末(スマホ)では、指で押す大きさにする", async () => {
  await emulateTouchScreen();
  await show();
  await animationsDone(document.body);
  const { width, height } = pressArea(closeButton.element());
  expect([width, height]).toEqual([touchSize(), touchSize()]);
});

describe("文言が長くて収まらないとき", () => {
  const LONG = "とても長い知らせ。".repeat(500);
  const text = () => closeButton.element().previousElementSibling as HTMLElement;

  it("文言を Tab で選んで矢印で動かせ、選んだまま「閉じる」をマウスで押したら、画面の見出しを選ぶ(選んでいた文言は消えるため)", async () => {
    const { onclose } = await show({ text: LONG });
    const heading = headingFarBelow();
    await userEvent.tab();
    expect(document.activeElement).toBe(text());
    await userEvent.keyboard("{ArrowDown}");
    await expect.poll(() => text().scrollTop).toBeGreaterThan(0);
    await userEvent.click(closeButton);
    expect(onclose).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(heading);
  });

  it("選んでいた文言が、窓を広げて収まったら、画面の見出しを選ぶ(動かせなくなると、ブラウザが選択を外すため)", async () => {
    await setViewport({ width: 320, height: 256 });
    await show({ text: "少し長い知らせ。".repeat(15) });
    const heading = headingFarBelow();
    await userEvent.tab();
    expect(document.activeElement).toBe(text());
    await setViewport({ width: 1280, height: 720 });
    await expect.poll(() => document.activeElement).toBe(heading);
  });

  it("動かせる文言から選択が外れただけなら(窓から離れた等)、見出しは選ばない", async () => {
    // 窓から離れる代わりに、選択をページに落とす
    allowFocusLoss();
    await show({ text: LONG });
    headingFarBelow();
    await userEvent.tab();
    text().blur();
    expect(document.activeElement).toBe(document.body);
  });

  it("サイドバーの裏に隠れている間は、文言も「閉じる」も Tab で選べなくする", async () => {
    await show({ text: LONG, covered: true });
    await userEvent.tab();
    expect(text().parentElement!.contains(document.activeElement)).toBe(false);
  });
});

it("空白のない長い名前でも、狭い画面で知らせからはみ出さない", async () => {
  const { container } = await show({ text: "W".repeat(60) });
  container.style.width = "240px";
  const text = closeButton.element().previousElementSibling!;
  expect(text.scrollWidth).toBeLessThanOrEqual(text.clientWidth);
});

it("文字を2倍にしたスマホでは、「閉じる」を文言の下に回す(文言が1行に1、2文字ずつにならないように)", async () => {
  await emulateTouchScreen();
  await setBrowserTextSize(32);
  // 知らせの幅は、幅 400px のスマホでの、最も広い幅
  const { container } = await show({ text: "入力していたメモが、完全に削除されました。" });
  container.style.width = "304px";
  await animationsDone(document.body);
  expect(closeButton.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
    page.getByText("入力していたメモが、完全に削除されました。").element().getBoundingClientRect()
      .bottom,
  );
});
