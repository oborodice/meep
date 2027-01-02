import { beforeEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { memo, memoImage } from "#shared/test/memo";
import { expectAnnounced } from "../../../test/announced";
import { expectCollected } from "../../../test/chromium";
import { fakeMemos, resetMemos } from "../../../test/fake-memos.svelte";
import { focusedOutsideInput } from "../../../test/outside-input";
import { focusStandIn } from "../../../test/stand-in";
import { fakeTouchPointer } from "../../../test/touch";
import { isVisuallyHidden } from "../../../test/visually-hidden";
import { queuedDone, quietPeriod } from "../../../test/wait";
import Announcer from "../../ui/Announcer.svelte";
import {
  focusCardImage,
  focusCardRow,
  focusCardRowOrNeighborIfLost,
  hasCard,
} from "../card-list-focus";
import UndoRemoveImages, { focusUndoRemove } from "./UndoRemoveImages.svelte";

// vi.mock はファイルの頭に移されて先に動くため、中で読み込む
vi.mock("../memos.svelte", async () => ({
  memos: (await import("../../../test/fake-memos.svelte")).fakeMemos,
}));

// マウスが主の端末(PC)か。スマホのふりをするときだけ差し替える(fakeTouchPointer)
vi.mock("../../focus/pointer", { spy: true });

// カードの中の、選ぶ場所(card-list-focus のテストで確かめている)。選んだことは、代わりのボタンを選んで表す
vi.mock("../card-list-focus", () => ({
  focusCardImage: vi.fn(() => (focusStandIn(), true)),
  focusCardRow: vi.fn(() => void focusStandIn()),
  focusCardRowOrNeighborIfLost: vi.fn(() => void focusStandIn()),
  hasCard: vi.fn(() => true),
}));

const notice = page.getByRole("status");
const undoButton = page.getByRole("button", { name: "元に戻す" });

beforeEach(() => {
  resetMemos();
  fakeMemos.undoRemoveImages.mockImplementation(() => (fakeMemos.removedImages = null));
});

// メモ a の画像 ids を外した。キーボードで外したら、隣の「×」を選んだ後に、「元に戻す」を選ぶ
function removed(...ids: string[]) {
  fakeMemos.removedImages = { memoId: "a", ids };
}
async function removedByKeyboard(...ids: string[]) {
  const nextRemoveButton = focusStandIn();
  nextRemoveButton.dataset.memoId = "a";
  removed(...ids);
  await focusUndoRemove();
  return nextRemoveButton;
}

it("外したら出し、続けて外したら枚数を伝え、元に戻せなくなったら消す", async () => {
  await render(UndoRemoveImages);
  await expect.element(notice).toBeEmptyDOMElement();
  removed("i1");
  await expect.element(notice).toHaveTextContent("画像を削除しました。 元に戻す");
  removed("i1", "i2");
  await expect.element(notice).toHaveTextContent("画像を2枚削除しました。 元に戻す");
  fakeMemos.removedImages = null;
  await expect.element(notice).toBeEmptyDOMElement();
});

it("マウス・指で外して押しても、本文から離れない。戻したことを、枚数を添えて読み上げにだけ伝える", async () => {
  fakeMemos.list = [memo("a", "買い物")];
  await render(Announcer);
  await render(UndoRemoveImages);
  const textarea = focusedOutsideInput("textarea");
  removed("i1", "i2");
  await expect.element(undoButton).toBeVisible();
  expect(document.activeElement).toBe(textarea);
  await expectAnnounced("画像を2枚元に戻しました。", () => userEvent.click(undoButton));
  expect(
    isVisuallyHidden(page.getByText("画像を2枚元に戻しました。").element().parentElement!),
  ).toBe(true);
  expect(fakeMemos.undoRemoveImages).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(textarea);
  removed("i1");
  await expectAnnounced("画像を元に戻しました。", () => userEvent.click(undoButton));
});

it("押しても、カードが今の画面になければ(ゴミ箱の画面等)、どのメモの画像を戻したかを、画面にも出す", async () => {
  vi.mocked(hasCard).mockReturnValueOnce(false);
  fakeMemos.list = [memo("b", "旅行"), memo("a", "")];
  // 本物と同じく、画像だけのメモは、戻すまで空のメモになっている
  fakeMemos.undoRemoveImages.mockImplementationOnce(() => {
    fakeMemos.list = [memo("b", "旅行"), memo("a", "", { images: [memoImage("i1")] })];
    fakeMemos.removedImages = null;
  });
  await render(Announcer);
  await render(UndoRemoveImages);
  removed("i1");
  await expectAnnounced("画像だけのメモの画像を元に戻しました。", () =>
    userEvent.click(undoButton),
  );
  const done = page.getByText("画像だけのメモの画像を元に戻しました。").element();
  expect(isVisuallyHidden(done.parentElement!)).toBe(false);
  expect(hasCard).toHaveBeenCalledExactlyOnceWith("a");
});

it("キーボードで外したら「元に戻す」を選び、続けて外しても選び直す。押したら、戻した画像を選ぶ", async () => {
  await render(UndoRemoveImages);
  await removedByKeyboard("i1");
  await expect.element(undoButton).toHaveFocus();
  await removedByKeyboard("i1", "i2");
  await expect.element(undoButton).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => focusCardImage).toHaveBeenCalledExactlyOnceWith("a", "i1");
  expect(focusCardRow).not.toHaveBeenCalled();
  expect(focusCardRowOrNeighborIfLost).not.toHaveBeenCalled();
});

it("戻した画像を選べなければ(ほかの画面にいる等)、カードの行を選ぶ", async () => {
  vi.mocked(focusCardImage).mockReturnValueOnce(false);
  await render(UndoRemoveImages);
  await removedByKeyboard("i1");
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => focusCardRow).toHaveBeenCalledExactlyOnceWith("a");
});

it("Esc で離れたら、選ぶ前にいた隣の「×」等に戻す(続けて外せるように)。それがもうなければ、カードの行を選ぶ", async () => {
  await render(UndoRemoveImages);
  const nextRemoveButton = await removedByKeyboard("i1");
  await userEvent.keyboard("{Escape}");
  expect(document.activeElement).toBe(nextRemoveButton);
  expect(focusCardRow).not.toHaveBeenCalled();

  const gone = await removedByKeyboard("i1", "i2");
  gone.remove();
  await userEvent.keyboard("{Escape}");
  expect(focusCardRow).toHaveBeenCalledExactlyOnceWith("a");
});

it("選ぶ前にいた所が消えたら、メモリに残さない", async () => {
  await render(UndoRemoveImages);
  // 消えた所を持つものを、テストの側に残さない(focusStandIn は、片付けるために持ち続ける)
  const gone = (() => {
    const button = document.body.appendChild(document.createElement("button"));
    button.focus();
    return new WeakRef(button);
  })();
  removed("i1");
  await focusUndoRemove();
  gone.deref()!.remove();
  await expectCollected(gone);
});

it("変換(IME)のための Esc では、「元に戻す」から離れない", async () => {
  await render(UndoRemoveImages);
  await removedByKeyboard("i1");
  await expect.element(undoButton).toHaveFocus();
  undoButton
    .element()
    .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", keyCode: 229, bubbles: true }));
  await quietPeriod();
  expect(document.activeElement).toBe(undoButton.element());
});

it("前にキーボードで外したのが、ほかのメモの画像なら、Esc では、そこに戻さない(関係のないメモの本文に打たないように)", async () => {
  await render(UndoRemoveImages);
  await removedByKeyboard("i1");
  fakeMemos.removedImages = { memoId: "b", ids: ["x"] };
  await expect.poll(() => undoButton.element().dataset.undoRemoved).toBe("b");
  undoButton.element().focus();
  await userEvent.keyboard("{Escape}");
  expect(focusCardRow).toHaveBeenCalledExactlyOnceWith("b");
});

it.each([
  ["マウスで続けて外して", ["i1", "i2", "i3"]],
  ["ほかの端末で一部が外されて", ["i1"]],
])(
  "「元に戻す」を選んでいる間に、%s出し直したら、新しい方を選び直す。Esc で戻る所は変えない",
  async (_, ids) => {
    await render(UndoRemoveImages);
    const nextRemoveButton = await removedByKeyboard("i1", "i2");
    const first = undoButton.element();
    removed(...ids);
    await expect.poll(() => first.isConnected).toBe(false);
    await expect.element(undoButton).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(document.activeElement).toBe(nextRemoveButton);
  },
);

it("サイドバーの裏に隠れている間は、「元に戻す」に Tab で移れない", async () => {
  await render(UndoRemoveImages, { actionsCovered: true });
  removed("i1");
  await expect.element(undoButton).toHaveAttribute("tabindex", "-1");
});

it("スマホで、本文を選んだまま外したら、キーボードを閉じるまで(知らせがその裏に隠れるため)、時間を止める", async () => {
  fakeTouchPointer();
  await render(UndoRemoveImages);
  const textarea = focusedOutsideInput("textarea");
  textarea.dataset.memoId = "a";
  removed("i1");
  await expect.poll(() => fakeMemos.holdRemovedImages).toHaveBeenCalledOnce();
  textarea.blur();
  expect(fakeMemos.releaseRemovedImages).toHaveBeenCalledOnce();
});

it("スマホでも、ほかのメモを打っている間は、時間を止めない(後から出ても、どのメモの画像か分からないため)", async () => {
  fakeTouchPointer();
  await render(UndoRemoveImages);
  const textarea = focusedOutsideInput("textarea");
  textarea.dataset.memoId = "b";
  removed("i1");
  await expect.element(undoButton).toBeVisible();
  expect(fakeMemos.holdRemovedImages).not.toHaveBeenCalled();
});

it("選んだまま、押さずに消えたら(ほかの端末・タブで外された等)、カードの行か隣を選ぶ", async () => {
  await render(UndoRemoveImages);
  await removedByKeyboard("i1");
  fakeMemos.removedImages = null;
  await expect.poll(() => focusCardRowOrNeighborIfLost).toHaveBeenCalledExactlyOnceWith("a");
});

it("選んでいないときに消えたら、選択を奪わない", async () => {
  await render(UndoRemoveImages);
  const textarea = focusedOutsideInput("textarea");
  removed("i1");
  await expect.element(undoButton).toBeVisible();
  fakeMemos.removedImages = null;
  await expect.element(undoButton).not.toBeInTheDocument();
  await queuedDone();
  expect(focusCardRowOrNeighborIfLost).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(textarea);
});

it("選んでいる間は、消えるまでの時間を止め、離れたら数え直す", async () => {
  await render(UndoRemoveImages);
  await removedByKeyboard("i1");
  expect(fakeMemos.holdRemovedImages).toHaveBeenCalledOnce();
  await userEvent.keyboard("{Escape}");
  expect(fakeMemos.releaseRemovedImages).toHaveBeenCalledOnce();
});
