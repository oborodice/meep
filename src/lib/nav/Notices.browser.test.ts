import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { createRawSnippet } from "svelte";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { fakeMemos, resetMemos } from "../../test/fake-memos.svelte";
import { fakeSyncStatus, resetSyncStatus } from "../../test/fake-sync-status.svelte";
import { emulateMedia, normalSpeedAnimations } from "../../test/chromium";
import { isInert } from "../../test/inert";
import { noticeBox } from "../../test/notice";
import { png } from "../../test/images";
import { setBrowserTextSize } from "../../test/text-size";
import { emulateTouchScreen } from "../../test/touch";
import { setViewport } from "../../test/viewport";
import { memo } from "#shared/test/memo";
import NoticesWithSpace from "../../test/NoticesWithSpace.svelte";
import { animationsDone, quietPeriod } from "../../test/wait";
import { followTypedMemo } from "../memos/TypedMemoGone.svelte";
import { announce } from "../ui/Announcer.svelte";
import { Attachments } from "../images/attach/attachments.svelte";
import { tellNotAttached } from "../images/attach/NotAttached.svelte";
import { MEMO_NAME_LENGTH, memoName } from "../memos/card/memo-name";
import SettingsMenu from "./SettingsMenu.svelte";

// 同期の状態・メモの状態は、値を変えると画面に伝わる置き換えにする。vi.mock はファイルの頭に移されて先に動くため、
// 上で読み込んだものはまだ使えず、中で読み込む(読み込んだものは同じものになる)
vi.mock("../sync/sync-status.svelte", async () => ({
  syncStatus: (await import("../../test/fake-sync-status.svelte")).fakeSyncStatus,
}));
vi.mock("../memos/memos.svelte", async () => ({
  memos: (await import("../../test/fake-memos.svelte")).fakeMemos,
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

// 知らせを積む囲み(NoticesWithSpace が、余白を出す要素のすぐ後に置く)
function stack(): HTMLElement {
  return document.querySelector("[data-space]")!.nextElementSibling as HTMLElement;
}

// 知らせの囲みの上の端から、画面の下の端まで(知らせの下の空きも含む)
function noticesReach(): number {
  return innerHeight - stack().getBoundingClientRect().top;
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
  Object.assign(fakeSyncStatus, { pending: 0, heldBy: null });
  fakeMemos.justTrashed = null;
  await expect.element(undoButton).not.toBeInTheDocument();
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
