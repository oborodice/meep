import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { createRawSnippet, flushSync } from "svelte";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { fakeMemos, resetMemos } from "../../../test/fake-memos.svelte";
import { fakeSyncStatus, resetSyncStatus } from "../../../test/fake-sync-status.svelte";
import { chromium, emulateMedia, normalSpeedAnimations } from "../../../test/chromium";
import { allowFocusLoss } from "../../../test/focus-guard";
import { isInert } from "../../../test/inert";
import { noticeBox } from "../../../test/notice";
import { png } from "../../../test/images";
import { emulateTouchScreen } from "../../../test/touch";
import { memo } from "#shared/test/memo";
import { centerOf, inWindow } from "../../../test/point";
import { focusStandIn } from "../../../test/stand-in";
import NoticesWithSpace from "../../../test/NoticesWithSpace.svelte";
import { setBrowserTextSize } from "../../../test/text-size";
import { WIDE, setViewport } from "../../../test/viewport";
import { animationsDone, quietPeriod } from "../../../test/wait";
import { followTypedMemo } from "../../memos/TypedMemoGone.svelte";
import { announce } from "../../ui/Announcer.svelte";
import { Attachments } from "../../images/attach/attachments.svelte";
import { tellNotAttached } from "../../images/attach/NotAttached.svelte";
import { MEMO_NAME_LENGTH, memoName } from "../../memos/card/memo-name";
import Notices from "./Notices.svelte";
import SettingsMenu from "./SettingsMenu.svelte";

// 同期の状態・メモの状態は、値を変えると画面に伝わる置き換えにする。vi.mock はファイルの頭に移されて先に動くため、
// 上で読み込んだものはまだ使えず、中で読み込む(読み込んだものは同じものになる)
vi.mock("../../sync/sync-status.svelte", async () => ({
  syncStatus: (await import("../../../test/fake-sync-status.svelte")).fakeSyncStatus,
}));
vi.mock("../../memos/memos.svelte", async () => ({
  memos: (await import("../../../test/fake-memos.svelte")).fakeMemos,
}));

const syncNotice = page.getByText(/^オフラインです/);
const undoButton = page.getByRole("button", { name: "元に戻す" });
const closeButton = page.getByRole("button", { name: "閉じる" });
const typedGone = page.getByText(/^入力していたメモが/);
const notAttached = page.getByText(/^「旅行」に添付できなかった画像があります。/);
const result = page.getByText("メモを戻しました。");

// 一覧の下に空けておく余白(Notices が決めた値)
function space(): number {
  return Number(document.querySelector("[data-space]")!.getAttribute("data-space"));
}

// 積んだ知らせをスクロールする囲み(NoticesWithSpace が、余白を出す要素のすぐ後に置く)
function scroller(): HTMLElement {
  return document.querySelector("[data-space]")!.nextElementSibling as HTMLElement;
}

// 知らせを積む囲み
function stack(): HTMLElement {
  return scroller().firstElementChild as HTMLElement;
}

// 全体が、スクロールする囲みの見える範囲にあるか(その上に出た分は、囲みに切られて見えない)
function expectInView(element: Element) {
  const { top, bottom } = element.getBoundingClientRect();
  expect(top).toBeGreaterThanOrEqual(scroller().getBoundingClientRect().top);
  expect(bottom).toBeLessThanOrEqual(innerHeight);
}

// 初めが、スクロールする囲みの上に隠れているか
function expectCutAbove(element: Element) {
  expect(element.getBoundingClientRect().top).toBeLessThan(scroller().getBoundingClientRect().top);
}

// スクロールする囲みの上の端から、画面の下の端まで(知らせの下の空きも含む)
function noticesReach(): number {
  return innerHeight - scroller().getBoundingClientRect().top;
}

beforeEach(() => {
  resetMemos();
  resetSyncStatus();
});

// 同期の知らせと取り消しが、両方出る状態にする
function bothDue() {
  Object.assign(fakeSyncStatus, { pending: 1, heldBy: "offline" });
  fakeMemos.justTrashed = "x";
}

// 本文を選んでいるメモが、ほかで消されたことにする
function typedMemoGoes() {
  const field = document.body.appendChild(document.createElement("textarea"));
  field.dataset.memoId = "gone";
  onTestFinished(() => field.remove());
  field.focus();
  const listChanged = followTypedMemo(() => []);
  listChanged();
  listChanged();
}

// どの知らせも出す
async function showAll() {
  bothDue();
  await render(NoticesWithSpace);
  typedMemoGoes();
  tellNotAttached("a", "「旅行」")("理由。");
  announce("メモを戻しました。", { onScreen: true });
  const all = [result, syncNotice, typedGone, notAttached, undoButton];
  for (const shown of all) await expect.element(shown).toBeVisible();
  return all.map((shown) => noticeBox(shown.element()));
}

it("画面の下に、操作の結果・同期の知らせ・入力中のメモが消えた知らせ・画像を添付できなかった知らせ・取り消しの順に、上から積む(押したばかりの操作の知らせを一番下に)", async () => {
  const boxes = await showAll();
  await animationsDone(document.body);
  const [done, sync, gone, image, undo] = boxes.map((box) => box.getBoundingClientRect());
  expect(done.bottom).toBeLessThanOrEqual(sync.top);
  expect(sync.bottom).toBeLessThanOrEqual(gone.top);
  expect(gone.bottom).toBeLessThanOrEqual(image.top);
  expect(image.bottom).toBeLessThanOrEqual(undo.top);
  expect(innerHeight - undo.bottom).toBeLessThan(40);
});

it.each([
  [320, 568, 16, "収まり", false],
  [320, 568, 32, "収まらなくても", true],
  [640, 360, 32, "収まらなくても", true],
])(
  "画像を添付できなかった知らせは、名前も理由も最も長いメモが続いて、%i×%i の画面(文字の大きさ %ipx)に%s、上の列にも画面の外にも掛からず、初めから終わりまで読めて、「閉じる」はいつも見える",
  async (width, height, textSize, _, scrolls) => {
    await emulateTouchScreen();
    await setBrowserTextSize(textSize);
    await setViewport({ width, height });
    await render(NoticesWithSpace);
    const attachments = new Attachments();
    await attachments.add([await png(`${"W".repeat(200)}.png`)]);
    const name = memoName(memo("a", "あ".repeat(MEMO_NAME_LENGTH + 1)));
    for (const key of ["a", "b"]) {
      attachments.leaveScreen(tellNotAttached(key, name));
      // 端末に保存できなかったときの理由が、最も長い。2枚分で「ほかにもあります。」も出す
      attachments.unsaved([...attachments.images, ...attachments.images]);
    }
    const last = page.getByText(/^ほかのメモにも/);
    await expect.element(last).toBeInTheDocument();
    await animationsDone(document.body);
    const rect = (element: Element) => element.getBoundingClientRect();
    const box = noticeBox(closeButton.element());
    const text = box.firstElementChild!;
    // 上の列は1行分の高さ(AppShell.svelte)
    expect(rect(box).top).toBeGreaterThanOrEqual(3.5 * textSize);
    expect(rect(box).bottom).toBeLessThanOrEqual(innerHeight);
    expect(rect(closeButton.element()).bottom).toBeLessThan(rect(box).bottom);
    expect(rect(text.firstElementChild!).top).toBeGreaterThanOrEqual(rect(text).top);
    expect(text.clientHeight).toBeGreaterThanOrEqual(
      3 * parseFloat(getComputedStyle(text).lineHeight),
    );
    text.scrollTo({ top: text.scrollHeight, behavior: "instant" });
    expect(text.scrollTop > 0).toBe(scrolls);
    expect(rect(last.element()).bottom).toBeLessThanOrEqual(rect(text).bottom + 1);
  },
);

it.each([
  [
    "取り消しだけ",
    () => {
      fakeMemos.justTrashed = "x";
    },
    undoButton,
  ],
  [
    "同期の知らせだけ",
    () => {
      Object.assign(fakeSyncStatus, { pending: 1, heldBy: "offline" });
    },
    syncNotice,
  ],
] as const)(
  "%s出ているときは、出ていない知らせの分の空きを作らない(読み上げの囲みは空のまま置いてある)",
  async (_, show, shown) => {
    show();
    await render(NoticesWithSpace);
    await expect.element(shown).toBeVisible();
    // 出るときの動き(少し縮めた大きさから広げる)に左右されないよう、描いた大きさではなく元の高さで比べる
    expect(stack().offsetHeight).toBe(noticeBox(shown.element()).offsetHeight);
  },
);

it("外した画像の取り消しも出し、メモの取り消しをその下に積む", async () => {
  fakeMemos.removedImages = { memoId: "a", ids: ["i1"] };
  await render(NoticesWithSpace);
  await expect.element(undoButton).toBeVisible();
  // 出ていない、メモの取り消しの分の空きは作らない
  expect(stack().offsetHeight).toBe(noticeBox(undoButton.element()).offsetHeight);
  fakeMemos.justTrashed = "x";
  await expect.element(undoButton.nth(1)).toBeVisible();
  const [image, trashed] = [0, 1].map((i) => noticeBox(undoButton.nth(i).element()));
  expect(image.textContent).toContain("画像を削除しました。");
  expect(image.getBoundingClientRect().bottom).toBeLessThanOrEqual(
    trashed.getBoundingClientRect().top,
  );
});

it("どの知らせも、出るたびに動く(読み上げの囲みは置いたままのため、知らせを積む枠の動きは囲みには任せられない)", async () => {
  await normalSpeedAnimations();
  const running = (await showAll()).map((box) =>
    box.getAnimations().some((animation) => (animation as CSSAnimation).animationName === "toast"),
  );
  expect(running).toEqual([true, true, true, true, true]);
});

it("動きを減らす設定の端末では、どの知らせも動かさずに出す", async () => {
  await emulateMedia([{ name: "prefers-reduced-motion", value: "reduce" }]);
  const moving = (await showAll()).map((box) => box.getAnimations().length);
  expect(moving).toEqual([0, 0, 0, 0, 0]);
});

it("知らせが出たら、余白を、知らせの上の端から画面の下の端まで広げる(知らせの下の空きの分も、選んだ所が知らせに掛からないように)", async () => {
  await render(NoticesWithSpace);
  expect(space()).toBe(0);
  bothDue();
  await expect.element(undoButton).toBeVisible();
  await expect.poll(space).toBe(noticesReach());
});

it("知らせが消えても、余白は狭めない(一番下まで動かしていたときに、一覧がずれないように)", async () => {
  bothDue();
  await render(NoticesWithSpace);
  await expect.element(undoButton).toBeVisible();
  await expect.poll(space).toBeGreaterThan(0);
  const shown = space();
  // 1つだけ消えたときも、全て消えたときも
  fakeMemos.justTrashed = null;
  await expect.element(undoButton).not.toBeInTheDocument();
  await quietPeriod();
  expect(space()).toBe(shown);
  Object.assign(fakeSyncStatus, { pending: 0, heldBy: null });
  await expect.element(syncNotice).not.toBeInTheDocument();
  // 知らせの高さは、消えた後に少し遅れて伝わるため、伝わるのを待ってから比べる
  await quietPeriod();
  expect(space()).toBe(shown);
});

it("画面が古い間は、取り消しを操作できなくし、同期の知らせの更新ボタンと、入力中のメモが消えた知らせ等の「閉じる」は操作できる", async () => {
  fakeSyncStatus.outdated = true;
  await render(NoticesWithSpace);
  typedMemoGoes();
  fakeMemos.justTrashed = "x";
  fakeMemos.removedImages = { memoId: "a", ids: ["i1"] };
  await userEvent.click(closeButton);
  tellNotAttached("a", "「旅行」")("理由。");
  await userEvent.click(closeButton);
  const updateButton = page.getByRole("button", { name: "更新する" });
  await expect.element(updateButton).toBeVisible();
  expect(isInert(updateButton.element())).toBe(false);
  expect(undoButton.all().map((button) => isInert(button.element()))).toEqual([true, true]);
});

it("押したボタンが消える操作の読み上げも、ここで読む(消える所の外に置き、引き出している間も読まれるように)", async () => {
  await render(NoticesWithSpace);
  announce("カテゴリを削除しました。");
  await expect
    .element(page.getByRole("status").getByText("カテゴリを削除しました。"))
    .toBeInTheDocument();
});

it("操作の結果を画面にも出しても、ほかの知らせを上下に動かさない(押そうとしたボタンがずれないように)", async () => {
  bothDue();
  await render(NoticesWithSpace);
  await expect.element(undoButton).toBeVisible();
  await animationsDone(document.body);
  const boxes = [syncNotice, undoButton].map((shown) => noticeBox(shown.element()));
  const places = () => boxes.map((box) => box.getBoundingClientRect().top);
  const before = places();
  announce("メモを戻しました。", { onScreen: true });
  await expect.element(result).toBeVisible();
  await animationsDone(document.body);
  expect(places()).toEqual(before);
});

describe("文字が大きく、知らせが画面の高さに収まらないとき", () => {
  // 幅 320px・高さ 568px のスマホで、2行になった上の列(161px)の下に残る高さ
  const ROOM = 407;

  async function showTooMany() {
    await setBrowserTextSize(32);
    await setViewport({ width: 320, height: 400 });
    bothDue();
    await render(NoticesWithSpace);
    await expect.element(undoButton).toBeVisible();
    await animationsDone(document.body);
    return { first: noticeBox(syncNotice.element()), last: noticeBox(undoButton.element()) };
  }

  it("一番下の知らせを見せ、上の知らせは、スクロールすれば初めから見える", async () => {
    const { first, last } = await showTooMany();
    expect(last.getBoundingClientRect().bottom).toBeLessThan(innerHeight);
    expectCutAbove(first);
    await chromium().send("Input.dispatchMouseEvent", {
      type: "mouseWheel",
      ...inWindow(centerOf(last)),
      deltaX: 0,
      deltaY: -10_000,
    });
    await expect
      .poll(() => first.getBoundingClientRect().top)
      .toBeGreaterThanOrEqual(scroller().getBoundingClientRect().top);
    expect(last.getBoundingClientRect().bottom).toBeGreaterThan(innerHeight);
  });

  it.each([
    [
      "積んだ上の方に出た、画面に収まる知らせは、初めから",
      () => announce("メモを戻しました。", { onScreen: true }),
      () => noticeBox(result.element()),
    ],
    [
      "オフラインの知らせに押し上げられる、操作の結果は、初めから",
      () => {
        fakeSyncStatus.pending = 0;
        flushSync();
        announce("メモを戻しました。", { onScreen: true });
        flushSync();
        fakeSyncStatus.pending = 1;
      },
      () => noticeBox(result.element()),
    ],
    [
      "スクロールして上を見ている間に、下に出た知らせは、終わりまで",
      () => {
        scroller().scrollTop = -scroller().scrollHeight;
        fakeMemos.justTrashed = "x";
      },
      () => noticeBox(undoButton.element()),
    ],
    [
      "スクロールして上を見ている間に、下に出た、外した画像の取り消しは、終わりまで",
      () => {
        scroller().scrollTop = -scroller().scrollHeight;
        fakeMemos.removedImages = { memoId: "a", ids: ["i1"] };
      },
      () => noticeBox(undoButton.element()),
    ],
  ])("%s見える所に動かす", async (_, show, box) => {
    await setBrowserTextSize(32);
    await setViewport({ width: 320, height: 568 });
    Object.assign(fakeSyncStatus, { pending: 1, heldBy: "offline" });
    await render(NoticesWithSpace);
    typedMemoGoes();
    await expect.element(closeButton).toBeVisible();
    show();
    for (const shown of [syncNotice, closeButton]) await expect.element(shown).toBeInTheDocument();
    await vi.waitUntil(box);
    await animationsDone(document.body);
    expectInView(box());
  });

  it("「元に戻す」を選んでいる間に、上に知らせが出ても、「元に戻す」を見える所に残す(すぐ押せるように)", async () => {
    await setBrowserTextSize(32);
    await setViewport({ width: 320, height: 400 });
    fakeMemos.justTrashed = "x";
    await render(NoticesWithSpace);
    await expect.element(undoButton).toHaveFocus();
    Object.assign(fakeSyncStatus, { pending: 1, heldBy: "offline" });
    await expect.element(syncNotice).toBeInTheDocument();
    await animationsDone(document.body);
    expectCutAbove(noticeBox(syncNotice.element()));
    expectInView(undoButton.element());
  });

  it("「閉じる」を選んでいる間に、下に知らせが出ても、「閉じる」を見える所に残す", async () => {
    await setBrowserTextSize(32);
    await setViewport({ width: 320, height: 400 });
    await render(NoticesWithSpace);
    typedMemoGoes();
    await expect.element(closeButton).toBeVisible();
    const chosen = closeButton.element() as HTMLElement;
    chosen.focus();
    tellNotAttached("a", "「旅行」")("画像として読み込めませんでした。");
    await expect.element(closeButton.nth(1)).toBeInTheDocument();
    await animationsDone(document.body);
    expect(document.activeElement).toBe(chosen);
    expectInView(chosen);
  });

  // 見出しを置き、収まらない知らせの、スクロールする所を選ぶ
  async function focusScroller() {
    await setBrowserTextSize(32);
    await setViewport({ width: 320, height: 200 });
    const heading = document.body.appendChild(document.createElement("h1"));
    heading.tabIndex = -1;
    onTestFinished(() => heading.remove());
    Object.assign(fakeSyncStatus, { pending: 1, heldBy: "offline" });
    await render(NoticesWithSpace);
    await expect.element(syncNotice).toBeVisible();
    await userEvent.tab();
    expect(document.activeElement).toBe(scroller());
    return heading;
  }
  const noticeGoes = () => Object.assign(fakeSyncStatus, { pending: 0, heldBy: null });

  it("スクロールする所を選んでいて、知らせが消えたら、見出しを選ぶ(選択をページの頭に落とさない)", async () => {
    const heading = await focusScroller();
    noticeGoes();
    await expect.poll(() => document.activeElement).toBe(heading);
  });

  it("スクロールする所を選んでいる印は、文字の色の 2px の線を、内側に出す(窓の端で切れないように)", async () => {
    await focusScroller();
    const { outlineWidth, outlineStyle, outlineColor, outlineOffset, color } =
      getComputedStyle(scroller());
    expect([outlineWidth, outlineStyle, outlineColor]).toEqual(["2px", "solid", color]);
    expect(outlineOffset).toBe("-2px");
  });

  it("知らせが消えたときに、もうほかの所を選んでいれば、見出しを選ばない", async () => {
    await focusScroller();
    noticeGoes();
    flushSync();
    const elsewhere = focusStandIn();
    await quietPeriod();
    expect(document.activeElement).toBe(elsewhere);
  });

  it("まだスクロールできるのに選択が外れただけなら(窓から離れた等)、見出しは選ばない", async () => {
    // 窓から離れる代わりに、選択をページに落とす
    allowFocusLoss();
    await focusScroller();
    scroller().blur();
    expect(document.activeElement).toBe(document.body);
  });

  it.each([
    ["「元に戻す」を選んでいるときに画面が古くなったら", { pending: 1 }, true],
    ["ほかの赤の知らせが、枠を残して、画面が古い知らせに替わったら", { saveFailed: true }, false],
  ])("%s、更新ボタンを見える所に出す", async (_, before, trashed) => {
    await setBrowserTextSize(32);
    await setViewport({ width: 320, height: ROOM });
    if (trashed) fakeMemos.justTrashed = "x";
    Object.assign(fakeSyncStatus, before);
    await render(NoticesWithSpace);
    if (!trashed) typedMemoGoes();
    await expect.element(trashed ? undoButton : closeButton).toBeVisible();
    fakeSyncStatus.outdated = true;
    const updateButton = page.getByRole("button", { name: "更新する" });
    await expect.element(updateButton).toBeInTheDocument();
    await quietPeriod();
    await animationsDone(document.body);
    expectInView(updateButton.element());
  });

  it("画面が古くなり、止めた所から知らせの文を選んでも、文の終わりの更新ボタンが見える", async () => {
    await setBrowserTextSize(32);
    await setViewport({ width: 320, height: ROOM });
    await render(NoticesWithSpace);
    const stopped = document.body.appendChild(document.createElement("div"));
    onTestFinished(() => stopped.remove());
    const field = stopped.appendChild(document.createElement("textarea"));
    field.focus();
    stopped.inert = true;
    Object.assign(fakeSyncStatus, { outdated: true, pending: 1 });
    const text = page.getByText(/^新しいバージョン/);
    await expect.element(text).toHaveFocus();
    await animationsDone(document.body);
    expectInView(page.getByRole("button", { name: "更新する" }).element());
    expectCutAbove(noticeBox(text.element()));
  });

  // ボタンのない知らせだけなら、ブラウザは、スクロールする所を Tab で止める(矢印キーで動かせるように)
  it.each([
    ["見えている間は、スクロールする所を Tab で選べる", false],
    ["サイドバーの裏に隠れている間は、スクロールする所も Tab で選ばない", true],
  ])("%s", async (_, actionsCovered) => {
    await setBrowserTextSize(32);
    await setViewport({ width: 320, height: 200 });
    Object.assign(fakeSyncStatus, { pending: 1, heldBy: "offline" });
    await render(Notices, { actionsCovered });
    await expect.element(syncNotice).toBeVisible();
    await userEvent.tab();
    expect(document.activeElement!.matches("[data-notices]")).toBe(!actionsCovered);
  });

  it("上に、本文2行分(3rem)を残す。余白も、そこまでにする(書いている行・選んだ所が、知らせの上に見えるように)", async () => {
    await showTooMany();
    expect(scroller().getBoundingClientRect().top).toBe(2 * 48);
    await expect.poll(space).toBe(innerHeight - 2 * 48);
  });
});

it("スクロールバーは出さない(つかんでも、囲みは押す・払うを受けず、後ろのページの文字を選んでしまうため)", async () => {
  await render(NoticesWithSpace);
  expect(getComputedStyle(scroller()).scrollbarWidth).toBe("none");
});

it("2本指で拡大して読んでいるときに出ても、見ている所を動かさない", async () => {
  await emulateTouchScreen();
  await render(NoticesWithSpace);
  const zoom = (pageScaleFactor: number) =>
    chromium().send("Emulation.setPageScaleFactor", { pageScaleFactor });
  onTestFinished(async () => void (await zoom(1)));
  await zoom(2);
  // 拡大されるのは、テストを入れた枠(iframe)ではなく、一番外の画面
  const view = window.top!.visualViewport!;
  await expect.poll(() => view.scale).toBe(2);
  const place = () => [view.pageLeft, view.pageTop];
  const before = place();
  announce("メモを戻しました。", { onScreen: true });
  await expect.element(result).toBeInTheDocument();
  await quietPeriod();
  expect(place()).toEqual(before);
});

it("知らせは、左右の真ん中に出す(一覧の列と真ん中がそろう)", async () => {
  await setViewport(WIDE);
  bothDue();
  await render(NoticesWithSpace);
  await expect.element(undoButton).toBeVisible();
  const { left, right } = stack().getBoundingClientRect();
  expect(left).toBeGreaterThan(0);
  expect(left).toBeCloseTo(WIDE.width - right, 0);
});

it.each([
  ["知らせがないとき", () => {}],
  ["知らせが収まるとき", bothDue],
])("%sは、スクロールするものがない(ホイールをページに渡す)", async (_, show) => {
  show();
  await render(NoticesWithSpace);
  // 読み上げだけに伝える囲みは、見えないが、知らせの上に少しはみ出す
  announce("カテゴリを削除しました。");
  await expect.element(page.getByText("カテゴリを削除しました。")).toBeInTheDocument();
  await expect.poll(() => undoButton.query() !== null).toBe(fakeMemos.justTrashed !== null);
  await animationsDone(document.body);
  expect(scroller().scrollHeight).toBe(scroller().clientHeight);
});

it("知らせの左右では、後ろのページを押せる", async () => {
  bothDue();
  await render(NoticesWithSpace);
  await expect.element(undoButton).toBeVisible();
  await animationsDone(document.body);
  const { top, left } = noticeBox(undoButton.element()).getBoundingClientRect();
  const beside = document.elementFromPoint(left - 5, top + 5);
  expect(scroller().contains(beside)).toBe(false);
});

// 重ねて出す層の見た目(枠の線・角・影・背景)。設定のメニューと比べる
function layerLook(element: Element) {
  const { borderTopColor, borderTopWidth, borderTopLeftRadius, boxShadow, backgroundColor } =
    getComputedStyle(element);
  return { borderTopColor, borderTopWidth, borderTopLeftRadius, boxShadow, backgroundColor };
}

it("どの知らせも、設定のメニューと同じ枠の線・影・背景で、ページから浮かせる(重ねて出す層の見せ方を1つにする)", async () => {
  await render(SettingsMenu, {
    children: createRawSnippet(() => ({ render: () => "<p>テーマ</p>" })),
  });
  const menu = layerLook(page.getByRole("group", { name: "設定", includeHidden: true }).element());
  const boxes = await showAll();
  await animationsDone(document.body);
  for (const box of boxes) expect(layerLook(box)).toEqual(menu);
});
