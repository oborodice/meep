import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { memo, memoImage } from "#shared/test/memo";
import { fakeMemos, resetMemos } from "../../test/fake-memos.svelte";
import {
  focusCard,
  focusNeighbor,
  focusNeighborRowIfLost,
  rememberCardNeighbor,
} from "./card-list-focus";
import UndoTrash from "./UndoTrash.svelte";
import { normalSpeedAnimations } from "../../test/chromium";
import { noticeBox } from "../../test/notice";
import { focusStandIn } from "../../test/stand-in";
import { animationsDone } from "../../test/wait";
import { borderContrast } from "../../test/color";
import { setBrowserTextSize } from "../../test/text-size";
import { emulateTouchScreen, touchSize } from "../../test/touch";
import { MEMO_NAME_LENGTH } from "./card/memo-name";
import Announcer from "../ui/Announcer.svelte";
import { expectAnnounced } from "../../test/announced";

// メモの状態は、値を変えると画面に伝わる置き換えにする。vi.mock はファイルの頭に移されて先に動くため、
// 上で読み込んだ fakeMemos はまだ使えず、中で読み込む(読み込んだものは同じものになる)
vi.mock("./memos.svelte", async () => ({
  memos: (await import("../../test/fake-memos.svelte")).fakeMemos,
}));

// 削除した後に選ぶ場所(card-list-focus のテストで確かめている)。選んだことは、代わりのボタンを選んで表す
// focusCard は、ふだんは戻したカードを選べたことにする
vi.mock("./card-list-focus", () => ({
  focusCard: vi.fn(() => (focusStandIn(), true)),
  focusNeighbor: vi.fn(() => void focusStandIn()),
  focusNeighborRowIfLost: vi.fn(() => void focusStandIn()),
  rememberCardNeighbor: vi.fn(),
}));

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

// 幅は、幅 320px・412px・400px のスマホでの、知らせの最も広い幅。18px の 266px は、文言に残る幅が 8rem に少し足りない
describe.each([
  [16, 272, "横"],
  [16, 364, "横"],
  [18, 266, "下"],
  [32, 304, "下"],
])("スマホで、文字の大きさ %ipx・知らせの幅 %ipx のとき", (textSize, width, place) => {
  it(`「元に戻す」を文言の${place}の右の端に置き、文言は残りの幅いっぱいに出す`, async () => {
    await emulateTouchScreen();
    await setBrowserTextSize(textSize);
    fakeMemos.trashed = [memo("a", "牛乳とパンと卵を買う", { trashedAt: 1 })];
    fakeMemos.justTrashed = "a";
    const { container } = await render(UndoTrash);
    container.style.width = `${width}px`;
    await animationsDone(notice.element());
    const box = noticeBox(undoButton.element());
    const text = box.firstElementChild!.getBoundingClientRect();
    const button = undoButton.element().getBoundingClientRect();
    const right =
      box.getBoundingClientRect().right - 1 - parseFloat(getComputedStyle(box).paddingRight);
    expect(button.right).toBeCloseTo(right, 0);
    if (place === "横") {
      expect(button.left - text.right).toBeCloseTo(textSize, 0);
    } else {
      expect(text.right).toBeCloseTo(right, 0);
      expect(button.top - text.bottom).toBeCloseTo(textSize / 2, 0);
    }
  });
});

// ボタンの中は知らせと同じ色のため、押せる所と分かるのは枠の線だけ
it.each(["light", "dark"])(
  "%s のテーマで、「元に戻す」の枠は、知らせの背景との比が3以上",
  async (theme) => {
    document.documentElement.dataset.theme = theme;
    await render(UndoTrash);
    fakeMemos.justTrashed = "a";
    await expect.element(undoButton).toBeVisible();
    expect(await borderContrast(undoButton.element())).toBeGreaterThanOrEqual(3);
  },
);

describe("「元に戻す」の高さ", () => {
  const height = async () => {
    fakeMemos.justTrashed = "a";
    await render(UndoTrash);
    // 出るときの動き(小さい所から現れる)が終わってから測る
    await animationsDone(notice.element());
    return undoButton.element().getBoundingClientRect().height;
  };

  it("指で触る端末(スマホ)では、指で押す高さにする", async () => {
    await emulateTouchScreen();
    expect(await height()).toBe(touchSize());
  });

  it("マウスが主の端末(PC)では、低いまま", async () => {
    expect(await height()).toBeLessThan(touchSize());
  });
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

it("選んでいる間・マウスを乗せている間は、消えるまでの時間を止め、両方から離れたら数え直す", async () => {
  fakeMemos.justTrashed = "a";
  await render(UndoTrash);
  await expect.element(undoButton).toHaveFocus();
  expect(fakeMemos.holdUndo).toHaveBeenCalledOnce();
  await userEvent.hover(undoButton);
  undoButton.element().blur();
  expect(fakeMemos.releaseUndo).not.toHaveBeenCalled();
  await userEvent.unhover(undoButton);
  expect(fakeMemos.releaseUndo).toHaveBeenCalledOnce();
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
  fakeMemos.justTrashed = "a";
  await render(Announcer);
  await render(UndoTrash);
  await expectAnnounced("ゴミ箱から戻しました。", () => userEvent.click(undoButton));
});
