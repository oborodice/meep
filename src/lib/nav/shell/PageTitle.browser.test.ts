import { beforeEach, expect, it, onTestFinished } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { isOneLine } from "../../../test/one-line";
import PageTitle from "./PageTitle.svelte";
import { nextFrame } from "../../../test/frame";
import { scrollPageTo } from "../../../test/scroll";
import { emulateTouchScreen, touchSize } from "../../../test/touch";
import { NARROW, WIDE, setViewport } from "../../../test/viewport";

const LONG = "とても長いカテゴリの名前".repeat(4);
const title = page.getByRole("heading", { level: 1 });
// 名前を広げるボタン(切れているときだけ出す)
const expandButton = title.getByRole("button");

beforeEach(async () => {
  await setViewport(NARROW);
});

it("長い名前は1行で切り、マウスを乗せると全体が出る(title)", async () => {
  await render(PageTitle, { title: LONG });
  await expect.element(expandButton).toHaveAttribute("title", LONG);
  const name = expandButton.element();
  expect(name.scrollWidth).toBeGreaterThan(name.clientWidth);
  expect(isOneLine(name)).toBe(true);
});

it("切れているときは押せ、押すと折り返して全体を出す。もう一度押すと畳む", async () => {
  await render(PageTitle, { title: LONG });
  await expect.element(expandButton).toHaveAttribute("aria-expanded", "false");
  await expandButton.click();
  await expect.element(expandButton).toHaveAttribute("aria-expanded", "true");
  const name = expandButton.element();
  expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
  expect(isOneLine(name)).toBe(false);
  await expandButton.click();
  await expect.element(expandButton).toHaveAttribute("aria-expanded", "false");
  expect(isOneLine(expandButton.element())).toBe(true);
});

it("切れているときのボタンは、名前は画面の名前のまま(見出しの名前にもなるため)、押すと何が起きるかを説明で伝える", async () => {
  await render(PageTitle, { title: LONG });
  await expect.element(expandButton).toHaveAccessibleName(LONG);
  await expect.element(title).toHaveAccessibleName(LONG);
  await expect.element(expandButton).toHaveAccessibleDescription("名前を全て表示");
  await expandButton.click();
  await expect.element(expandButton).toHaveAccessibleDescription("名前を折りたたむ");
  await expandButton.click();
  await expect.element(expandButton).toHaveAccessibleDescription("名前を全て表示");
});

// マウスが主の端末(PC)で1行分のままなのは、上の、1行で切るテストで確かめている
it("指で触る端末(スマホ)では、切れているときのボタンを、指で押す高さにする。広げたら、名前の全体が収まる高さに伸びる", async () => {
  await emulateTouchScreen();
  await render(PageTitle, { title: LONG });
  await expect.element(expandButton).toBeInTheDocument();
  const name = expandButton.element();
  expect(name.getBoundingClientRect().height).toBe(touchSize());
  await expandButton.click();
  await expect.element(expandButton).toHaveAttribute("aria-expanded", "true");
  expect(name.clientHeight).toBeGreaterThan(touchSize());
  expect(name.scrollHeight).toBeLessThanOrEqual(name.clientHeight);
});

it("名前が変わったら(ほかの画面に移ったら)畳む", async () => {
  const { rerender } = await render(PageTitle, { title: LONG });
  await expandButton.click();
  await rerender({ title: `${LONG}その2` });
  await expect.element(expandButton).toHaveAttribute("aria-expanded", "false");
});

it("切れていない名前は、押せない", async () => {
  await render(PageTitle, { title: "買い物" });
  await expect.element(title).toHaveTextContent("買い物");
  await expect.element(expandButton).not.toBeInTheDocument();
});

it("名前・幅が変わったら、切れているかを見直す", async () => {
  const { rerender } = await render(PageTitle, { title: "買い物" });
  await nextFrame();
  // 名前が長くなって切れたら、押せる(欄の大きさは変わらないため、名前で測り直す)
  await rerender({ title: LONG });
  await expect.element(expandButton).toBeInTheDocument();
  // 幅が広くなって収まったら、押せない
  await setViewport(WIDE);
  await expect.element(expandButton).not.toBeInTheDocument();
  // 狭くなって、また切れたら押せる
  await setViewport(NARROW);
  await expect.element(expandButton).toBeInTheDocument();
});

it("広げている間は、幅が広くなっても畳まない(押せるまま)", async () => {
  await render(PageTitle, { title: LONG });
  await expandButton.click();
  await setViewport(WIDE);
  await expect.element(expandButton).toHaveAttribute("aria-expanded", "true");
});

it("ボタンを選んだまま幅が広くなってボタンが消えたら、見出しを選ぶ", async () => {
  await render(PageTitle, { title: LONG });
  (expandButton.element() as HTMLElement).focus();
  await setViewport(WIDE);
  await expect.element(expandButton).not.toBeInTheDocument();
  await expect.element(title).toHaveFocus();
});

it("ボタンの代わりに見出しを選んでも、ページは動かない(アプリでは、いつも見えている上の列にあるため)", async () => {
  await render(PageTitle, { title: LONG });
  document.body.style.paddingBottom = "3000px";
  onTestFinished(() => {
    document.body.style.paddingBottom = "";
  });
  (expandButton.element() as HTMLElement).focus();
  scrollPageTo(1000);
  await setViewport(WIDE);
  await expect.element(title).toHaveFocus();
  expect(window.scrollY).toBe(1000);
});

it("ボタンを選んでいなければ、幅が広くなってボタンが消えても、見出しを選ばない", async () => {
  await render(PageTitle, { title: LONG });
  await expect.element(expandButton).toBeInTheDocument();
  await setViewport(WIDE);
  await expect.element(expandButton).not.toBeInTheDocument();
  await expect.element(title).not.toHaveFocus();
});

it("名前は18pxの太字(本文の16pxより一段大きい見出し)", async () => {
  await render(PageTitle, { title: "全てのメモ" });
  const style = getComputedStyle(page.getByRole("heading", { level: 1 }).element());
  expect(style.fontSize).toBe("18px");
  expect(style.fontWeight).toBe("700");
});
