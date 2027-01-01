import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { memo, memoImage } from "#shared/test/memo";
import { fakeMemos, resetMemos } from "../../../test/fake-memos.svelte";
import {
  focusCard,
  focusNeighbor,
  focusNeighborRowIfLost,
  rememberCardNeighbor,
} from "../card-list-focus";
import UndoTrash from "./UndoTrash.svelte";
import { normalSpeedAnimations } from "../../../test/chromium";
import { noticeBox } from "../../../test/notice";
import { fakeTouchPointer } from "../../../test/touch";
import { focusedOutsideInput } from "../../../test/outside-input";
import { focusStandIn } from "../../../test/stand-in";
import { animationsDone, quietPeriod } from "../../../test/wait";
import { MEMO_NAME_LENGTH } from "../card/memo-name";
import Announcer from "../../ui/Announcer.svelte";
import { expectAnnounced } from "../../../test/announced";
import { isVisuallyHidden } from "../../../test/visually-hidden";

// メモの状態は、値を変えると画面に伝わる置き換えにする。vi.mock はファイルの頭に移されて先に動くため、
// 上で読み込んだ fakeMemos はまだ使えず、中で読み込む(読み込んだものは同じものになる)
vi.mock("../memos.svelte", async () => ({
  memos: (await import("../../../test/fake-memos.svelte")).fakeMemos,
}));

// 削除した後に選ぶ場所(card-list-focus のテストで確かめている)。選んだことは、代わりのボタンを選んで表す
// focusCard は、ふだんは戻したカードを選べたことにする
vi.mock("../card-list-focus", () => ({
  focusCard: vi.fn(() => (focusStandIn(), true)),
  focusNeighbor: vi.fn(() => void focusStandIn()),
  focusNeighborRowIfLost: vi.fn(() => void focusStandIn()),
  rememberCardNeighbor: vi.fn(),
}));

// マウスが主の端末(PC)か。スマホのふりをするときだけ差し替える(fakeTouchPointer)
vi.mock("../../focus/pointer", { spy: true });

const notice = page.getByRole("status");
const undoButton = page.getByRole("button", { name: "元に戻す" });

beforeEach(() => {
  resetMemos();
});

it("ゴミ箱に入れた直後に出し、取り消しの時間が過ぎたら消す", async () => {
  fakeMemos.trashed = [memo("a", "買い物", { trashedAt: 1 })];
  await render(UndoTrash);
  fakeMemos.justTrashed = "a";
  await expect.element(undoButton).toBeVisible();
  fakeMemos.justTrashed = null;
  await expect.element(notice).toBeEmptyDOMElement();
});

it("どのメモを入れたかを伝える。続けて入れたら、後のメモの名前に替える(名前の付け方は memo-name のテスト)", async () => {
  fakeMemos.trashed = [
    memo("a", "買い物\n牛乳", { trashedAt: 1 }),
    memo("b", "旅行の準備", { trashedAt: 2 }),
  ];
  await render(UndoTrash);
  fakeMemos.justTrashed = "a";
  await expect.element(notice).toHaveTextContent("「買い物」をゴミ箱に移動しました。 元に戻す");
  fakeMemos.justTrashed = "b";
  await expect.element(notice).toHaveTextContent("「旅行の準備」をゴミ箱に移動しました。 元に戻す");
});

it("画像だけのメモも、何を入れたかを伝える", async () => {
  fakeMemos.trashed = [memo("a", "", { trashedAt: 1, images: [memoImage("i1")] })];
  fakeMemos.justTrashed = "a";
  await render(UndoTrash);
  await expect.element(notice).toHaveTextContent("画像だけのメモをゴミ箱に移動しました。 元に戻す");
});

it("長い名前は短く切り、空白がなくても、狭い画面で知らせからはみ出さない", async () => {
  fakeMemos.trashed = [memo("a", "W".repeat(MEMO_NAME_LENGTH + 1), { trashedAt: 1 })];
  fakeMemos.justTrashed = "a";
  const { container } = await render(UndoTrash);
  container.style.width = "240px";
  await expect
    .element(notice)
    .toHaveTextContent(`「${"W".repeat(MEMO_NAME_LENGTH)}…」をゴミ箱に移動しました。 元に戻す`);
  await animationsDone(notice.element());
  const box = noticeBox(undoButton.element());
  expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
  expect(undoButton.element().getBoundingClientRect().right).toBeLessThanOrEqual(
    box.getBoundingClientRect().right,
  );
});

it("「元に戻す」を押したら、ゴミ箱から戻す", async () => {
  fakeMemos.justTrashed = "a";
  await render(UndoTrash);
  await userEvent.click(page.getByRole("button", { name: "元に戻す" }));
  expect(fakeMemos.undoTrash).toHaveBeenCalledOnce();
});

it("続けて入れたら、出し直す(新しく入れたことが分かるように)", async () => {
  await normalSpeedAnimations();
  fakeMemos.justTrashed = "a";
  await render(UndoTrash);
  // 出るときの動き(CSS の animation)が終わってから、続けて入れる。
  // ボタンの色の移り変わり(transition)は、前のテストの選択等でも動くため、数えない
  const running = () =>
    notice
      .element()
      .getAnimations({ subtree: true })
      .filter((animation) => animation instanceof CSSAnimation);
  await expect.poll(() => running().length).toBeGreaterThan(0);
  await animationsDone(notice.element());
  fakeMemos.justTrashed = "b";
  await expect.poll(() => running().length).toBeGreaterThan(0);
});

it("出たら「元に戻す」を選ぶ(削除したカードのボタンは消えるため)。続けて入れても選ぶ", async () => {
  await render(UndoTrash);
  fakeMemos.justTrashed = "a";
  await expect.element(undoButton).toHaveFocus();
  const first = undoButton.element();
  fakeMemos.justTrashed = "b";
  await expect.poll(() => undoButton.element()).not.toBe(first);
  await expect.element(undoButton).toHaveFocus();
});

it("画像を外して空になったメモから離れて出たときは、「元に戻す」を選ばず、離れた先を選んだままにする", async () => {
  fakeMemos.undoTakesFocus = false;
  const elsewhere = focusStandIn();
  await render(UndoTrash);
  fakeMemos.justTrashed = "a";
  await expect.element(undoButton).toBeVisible();
  expect(document.activeElement).toBe(elsewhere);
});

it("「元に戻す」を選んでいる間に、画像を外して空になったメモがゴミ箱に入って出し直したら、新しい方を選ぶ(選択がページの頭に落ちないように)", async () => {
  await render(UndoTrash);
  fakeMemos.justTrashed = "a";
  await expect.element(undoButton).toHaveFocus();
  const first = undoButton.element();
  fakeMemos.undoTakesFocus = false;
  fakeMemos.justTrashed = "b";
  await expect.poll(() => first.isConnected).toBe(false);
  await expect.element(undoButton).toHaveFocus();
});

it("マウスで押しても、押し終えるまで、選んでいる所(空にしたほかのカード等)から離れない。空にしたカードを選んだまま来たと分かる印を付ける", async () => {
  fakeMemos.undoTakesFocus = false;
  const elsewhere = focusStandIn();
  fakeMemos.justTrashed = "a";
  await render(UndoTrash);
  let selected: Element | null = null;
  fakeMemos.undoTrash.mockImplementationOnce(() => {
    selected = document.activeElement;
  });
  await userEvent.click(undoButton);
  expect(selected).toBe(elsewhere);
  await expect.element(undoButton).toHaveAttribute("data-undo-trash");
});

it("押したら、戻したカードを選ぶ", async () => {
  fakeMemos.undoTrash.mockImplementationOnce(() => (fakeMemos.justTrashed = null));
  fakeMemos.justTrashed = "a";
  await render(UndoTrash);
  await userEvent.click(undoButton);
  await expect.poll(() => focusCard).toHaveBeenCalledExactlyOnceWith("a");
});

it("押したとき、戻したカードが画面から消えて選べないなら(ゴミ箱の画面)、戻す前に覚えた隣を選ぶ", async () => {
  vi.mocked(focusCard).mockReturnValueOnce(false);
  fakeMemos.undoTrash.mockImplementationOnce(() => {
    // 戻す前に、隣を覚えておく(戻した後では、どこにあったか分からないため)
    expect(rememberCardNeighbor).toHaveBeenCalledExactlyOnceWith("a");
    fakeMemos.justTrashed = null;
  });
  fakeMemos.justTrashed = "a";
  await render(UndoTrash);
  await userEvent.click(undoButton);
  await expect.poll(() => focusNeighbor).toHaveBeenCalledOnce();
  expect(fakeMemos.undoTrash).toHaveBeenCalledOnce();
});

it("Esc で離れたら、削除したカードの隣を選ぶ", async () => {
  fakeMemos.justTrashed = "a";
  await render(UndoTrash);
  await expect.element(undoButton).toHaveFocus();
  await userEvent.keyboard("{Escape}");
  expect(focusNeighbor).toHaveBeenCalledOnce();
});

it("変換(IME)のための Esc では、「元に戻す」から離れない", async () => {
  fakeMemos.justTrashed = "a";
  await render(UndoTrash);
  await expect.element(undoButton).toHaveFocus();
  undoButton
    .element()
    .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", keyCode: 229, bubbles: true }));
  await quietPeriod();
  expect(document.activeElement).toBe(undoButton.element());
});

it("選んだまま、押さずに消えたら(ほかの端末・タブで戻された・消された)、削除したカードの隣の行を選ぶ", async () => {
  fakeMemos.justTrashed = "a";
  await render(UndoTrash);
  await expect.element(undoButton).toHaveFocus();
  fakeMemos.justTrashed = null;
  await expect.element(undoButton).not.toBeInTheDocument();
  expect(focusNeighborRowIfLost).toHaveBeenCalledOnce();
});

it("選んでいないときに消えたら(ほかを選んでいて、時間が過ぎた等)、隣を選ばない(選択を奪わない)", async () => {
  fakeMemos.justTrashed = "a";
  await render(UndoTrash);
  await expect.element(undoButton).toHaveFocus();
  undoButton.element().blur();
  fakeMemos.justTrashed = null;
  await expect.element(undoButton).not.toBeInTheDocument();
  expect(focusNeighborRowIfLost).not.toHaveBeenCalled();
});

it("押して消えたとき・続けて入れて出し直したときは、隣を選ばない(戻したカード・新しい「元に戻す」を選ぶため)", async () => {
  fakeMemos.undoTrash.mockImplementationOnce(() => (fakeMemos.justTrashed = null));
  fakeMemos.justTrashed = "a";
  await render(UndoTrash);
  await expect.element(undoButton).toHaveFocus();
  fakeMemos.justTrashed = "b";
  await expect.element(undoButton).toHaveFocus();
  await userEvent.click(undoButton);
  await expect.poll(() => focusCard).toHaveBeenCalledOnce();
  expect(focusNeighbor).not.toHaveBeenCalled();
  expect(focusNeighborRowIfLost).not.toHaveBeenCalled();
});

it("選んでいる間は、消えるまでの時間を止め、離れたら数え直す", async () => {
  fakeMemos.justTrashed = "a";
  await render(UndoTrash);
  await expect.element(undoButton).toHaveFocus();
  expect(fakeMemos.holdUndo).toHaveBeenCalledOnce();
  undoButton.element().blur();
  expect(fakeMemos.releaseUndo).toHaveBeenCalledOnce();
});

it.each([
  [
    "画像を外して空になったメモから離れた先で打っているなら、スマホでは、キーボードを閉じるまで時間を止める(知らせがその裏に隠れるため)",
    false,
    1,
  ],
  ["「元に戻す」を選んだ後に、ほかのメモを打ち始めても、時間は止めない", true, 0],
])("%s", async (_, undoTakesFocus, held) => {
  fakeTouchPointer();
  fakeMemos.undoTakesFocus = undoTakesFocus;
  const textarea = focusedOutsideInput("textarea");
  fakeMemos.justTrashed = "a";
  await render(UndoTrash);
  await expect.element(undoButton).toBeVisible();
  fakeMemos.holdUndo.mockClear();
  textarea.blur();
  textarea.focus();
  expect(fakeMemos.holdUndo).toHaveBeenCalledTimes(held);
});

it("マウスを乗せたまま知らせが消えても、次の知らせは、選択が外れたら数え直す(乗せている印を残さない)", async () => {
  fakeMemos.justTrashed = "a";
  await render(UndoTrash);
  await userEvent.hover(undoButton);
  // 押した等で消えると、消えた要素からはマウスが離れた知らせが来ない
  fakeMemos.justTrashed = null;
  await expect.element(undoButton).not.toBeInTheDocument();
  await userEvent.hover(page.elementLocator(document.body), { position: { x: 0, y: 0 } });

  fakeMemos.justTrashed = "b";
  await expect.element(undoButton).toHaveFocus();
  undoButton.element().blur();
  expect(fakeMemos.releaseUndo).toHaveBeenCalledOnce();
});

it("押したら、戻したことを読み上げに伝える(選び直すカードだけでは、戻ったか分からないため)", async () => {
  fakeMemos.trashed = [memo("a", "買い物", { trashedAt: 1 })];
  fakeMemos.justTrashed = "a";
  await render(Announcer);
  await render(UndoTrash);
  await expectAnnounced("ゴミ箱から戻しました。", () => userEvent.click(undoButton));
});

it("押しても、戻したカードが画面に出ないなら(ゴミ箱の画面等)、どのメモをどこへ戻したかを、画面にも出し、1度だけ読み上げる", async () => {
  vi.mocked(focusCard).mockReturnValueOnce(false);
  fakeMemos.trashed = [memo("a", "買い物\n牛乳", { trashedAt: 1 })];
  fakeMemos.justTrashed = "a";
  // 本物と同じく、戻したらゴミ箱の一覧から外して取り消しを消す
  fakeMemos.undoTrash.mockImplementationOnce(() => {
    fakeMemos.trashed = [];
    fakeMemos.justTrashed = null;
  });
  const { container } = await render(Announcer);
  const said: (string | null)[] = [];
  const reading = new MutationObserver((records) => {
    for (const { addedNodes } of records)
      said.push(...[...addedNodes].map((node) => node.textContent).filter(Boolean));
  });
  reading.observe(container, { childList: true, subtree: true });
  onTestFinished(() => reading.disconnect());
  await render(UndoTrash);
  await userEvent.click(undoButton);
  const done = page.elementLocator(container).getByText("「買い物」を「全てのメモ」に戻しました。");
  await expect.element(done).toBeVisible();
  expect(isVisuallyHidden(done.element().parentElement!)).toBe(false);
  expect(said).toEqual(["「買い物」を「全てのメモ」に戻しました。"]);
});
