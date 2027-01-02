import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { hasSelectedFrame, lineColor } from "../../../test/color";
import { MAX_BODY_LENGTH, type Memo } from "#shared/memo";
import { spokenLengthLabel } from "../../ui/length-label";
import { MAX_IMAGES } from "#shared/image";
import { memo as makeMemo, memoImage } from "#shared/test/memo";
import { useFakeTimeouts } from "#shared/test/fake-timeouts";
import { LOADING_DELAY_MS } from "../../images/viewer/LoadingMark.svelte";
import { THUMBNAIL_SLOTS } from "./CardThumbnails.svelte";
import { resizeImage, UnreadableImageError, type ResizedImage } from "../../images/resize";
import { nextFrame } from "../../../test/frame";
import { gate } from "../../../test/gate";
import { imageFile, nameOf, resized } from "../../../test/images";
import { commitComposition, startComposing } from "../../../test/ime";
import { lines } from "../../../test/lines";
import { spacing } from "../../../test/spacing";
import { centerOf } from "../../../test/point";
import { overlaps } from "../../../test/overlaps";
import { pressArea } from "../../../test/press-area";
import { emulateMedia } from "../../../test/chromium";
import { DEFAULT_SIZE, NARROWEST_WIDE, WIDEST_NARROW, setViewport } from "../../../test/viewport";
import { paste } from "../../../test/paste";
import { spinner, spinners } from "../../../test/placement";
import { pickFiles } from "../../../test/pick-files";
import { drag, dropFiles, dropOutlined } from "../../../test/drop";
import MemoCard from "./MemoCard.svelte";
import Announcer, { announce } from "../../ui/Announcer.svelte";
import { expectAnnounced } from "../../../test/announced";
import { loadImage } from "../../images/load";
import { formatMemoTime } from "./memo-time";
import { memos as realMemos } from "../memos.svelte";
import { syncStatus } from "../../sync/sync-status.svelte";
import { focusCardRow, rememberNeighbor } from "../card-list-focus";
import { focusUndoRemove } from "../undo-offer/UndoRemoveImages.svelte";
import { queuedDone, quietPeriod } from "../../../test/wait";
import { allowFocusLoss } from "../../../test/focus-guard";
import { focusStandIn } from "../../../test/stand-in";
import { tooltipText } from "../../../test/tooltip";
import { fakeRoute, resetRoute } from "../../../test/fake-route.svelte";
import { TRASH } from "../../nav/routes";
import { setBrowserTextSize } from "../../../test/text-size";
import { emulateTouchScreen, fakeTouchPointer, touchSize } from "../../../test/touch";

// メモの状態の変え方。端末の保存・送信は、src/lib/memos/memos.integration.test.ts で確かめている(外した画像は、src/lib/memos/undo-offer/image-removal.integration.test.ts)
vi.mock("../memos.svelte", () => ({
  memos: {
    list: [],
    trashed: [],
    updateBody: vi.fn(),
    moveToTrash: vi.fn(),
    deleteForever: vi.fn(),
    useCard: vi.fn(),
    imageCount: vi.fn(),
    hiddenImageCount: vi.fn(() => 0),
    addImages: vi.fn(async () => 0),
    removeImage: vi.fn(),
    trashEmptied: vi.fn(() => false),
    startConversion: vi.fn(),
    endConversion: vi.fn(),
    blurBody: vi.fn(),
    arrivedBody: vi.fn(),
    isEmptiedHere: vi.fn(() => true),
  } satisfies Partial<typeof realMemos>,
}));

// 今の画面。本物は、テストを動かしている画面の URL を変えてしまうため、置き換える
vi.mock("../../nav/route.svelte", async () => ({
  route: (await import("../../../test/fake-route.svelte")).fakeRoute,
}));

// 画像の読み方。カードのサムネイルは CardThumbnails のテストで確かめているため、ここではまだないことにする(端末の保存・サーバに触らないように)
vi.mock("../../images/load", () => ({ loadImage: vi.fn(async () => undefined) }));

// 削除した後・「完了」を押した後に選ぶ場所(card-list-focus のテストで確かめている)。
// 「完了」の後に選ぶカードの行は、このテストにはないため、カードの外の所を選ぶ
vi.mock("../card-list-focus", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../card-list-focus")>()),
  rememberNeighbor: vi.fn(),
  focusCardRow: vi.fn(() => focusStandIn()),
}));

// マウスが主の端末(PC)か。ふだんは本物のまま(テストのブラウザは PC)で、スマホのふりをするときだけ差し替える(fakeTouchPointer)
vi.mock("../../focus/pointer", { spy: true });

// 画像を縮める処理。ふだんは、ファイルの名前の縮めた画像をすぐ返す(縮めることは、resize のテストで確かめている)
vi.mock("../../images/resize", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../images/resize")>()),
  resizeImage: vi.fn(async (file: File) => resized(file.name)),
}));

// 送れるのを待っているか。いつ待っているとするかは、sync-status の結合テストで確かめている
vi.mock("../../sync/sync-status.svelte", () => ({
  syncStatus: { isWaiting: vi.fn(() => false) } satisfies Partial<typeof syncStatus>,
}));

// 今のメモ(ゴミ箱の外)。カードが消えた後にも変わるため、テストの中から変える
const memos = realMemos as Omit<typeof realMemos, "list" | "trashed"> & {
  list: Memo[];
  trashed: Memo[];
};

// キーボードで画像を外した後に、画面の下の「元に戻す」を選ぶこと(UndoRemoveImages のテストで確かめている)
vi.mock("../undo-offer/UndoRemoveImages.svelte", () => ({ focusUndoRemove: vi.fn() }));

// 読み上げに伝えること。本物のまま、何を伝えたかも確かめる
vi.mock("../../ui/Announcer.svelte", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../ui/Announcer.svelte")>();
  return { ...original, announce: vi.fn(original.announce) };
});

// カードが消えた後に、画像を付けられなかったことの伝え方(知らせの出し方は、NotAttached のテストで確かめている)
const told = vi.hoisted(() => vi.fn<(id: string, target: string, message: string) => void>());
vi.mock(
  "../../images/attach/NotAttached.svelte",
  () =>
    ({
      tellNotAttached: (id, target) => (message) => told(id, target, message),
    }) satisfies Partial<typeof import("../../images/attach/NotAttached.svelte")>,
);

const ID = "00000000-0000-4000-8000-000000000001";

// 縮め終えるのを待たせる画像。テストの終わりには必ず終える
// (付け足す画像は、同じメモのカードで共有する。待たせたまま落ちると、後のテストのカードまで、縮めている途中のままになるため)
function heldImage() {
  const held = Promise.withResolvers<ResizedImage>();
  onTestFinished(() => held.resolve(resized("held")));
  return held;
}
// 折りたたむのは、10行を超えたとき
const ELEVEN_LINES = lines(11);

const input = page.getByRole("textbox", { name: "メモ" });
const deleteButton = page.getByRole("button", { name: /^「.*」を削除$/ });
// 付けられなかった画像と、上限の枚数の知らせ(長すぎるときの知らせの囲みも、いつも置いてあるため、中の並びで見分ける)
const imageErrors = page.getByRole("alert").filter({ has: page.getByRole("list") });

function textarea(): HTMLTextAreaElement {
  return input.element() as HTMLTextAreaElement;
}

// 入力欄から離れる(カードは、離れたときの処理を、選択が外れた知らせが済んでから行うため、それを待つ)
async function leave() {
  textarea().blur();
  await queuedDone();
}

// 画面を閉じる
function closePage() {
  window.dispatchEvent(new PageTransitionEvent("pagehide"));
}

// body のメモのカードを出す。本物の memos と同じく、編集したら新しい本文を、画像を外したら残りの画像をカードに渡し直す。
// 返す changeTo は、ほかの端末やタブで本文が変わったときの代わり
async function shown(body: string, overrides: Partial<Memo> = {}) {
  let memo: Memo = makeMemo(ID, body, overrides);
  memos.list = [memo];
  memos.trashed = [];
  const rendered = await render(MemoCard, { memo });
  const change = (patch: Partial<Memo>) => {
    memo = { ...memo, ...patch };
    memos.list = [memo];
    return rendered.rerender({ memo });
  };
  const changeTo = (next: string) => change({ body: next });
  vi.mocked(memos.updateBody).mockImplementation((_, body) => void changeTo(body));
  vi.mocked(memos.deleteForever).mockImplementation((id) => {
    memos.list = memos.list.filter((item) => item.id !== id);
  });
  // 付けた画像は、一覧のメモに付く(カードには、change で渡し直す)
  vi.mocked(memos.addImages).mockImplementation(async (_, images) => {
    const added = images.map((_, i) => memoImage(`added${i}`));
    memos.list = memos.list.map((item) => ({ ...item, images: [...item.images, ...added] }));
    return 0;
  });
  vi.mocked(memos.imageCount).mockImplementation(() => memos.list[0]?.images.length ?? 0);
  vi.mocked(memos.removeImage).mockImplementation(
    (_, imageId) => void change({ images: memo.images.filter(({ id }) => id !== imageId) }),
  );
  return { change, changeTo, unmount: rendered.unmount };
}

// 空のメモは、ほかの端末やタブで空にしたもの
function emptiedElsewhere() {
  vi.mocked(memos.isEmptiedHere).mockReturnValue(false);
  onTestFinished(() => {
    vi.mocked(memos.isEmptiedHere).mockReset();
  });
}

// 変換中に、ほかの端末やタブから本文が届いた(まだ出していない)
function arrived(body: string) {
  vi.mocked(memos.arrivedBody).mockReturnValue(body);
  onTestFinished(() => {
    vi.mocked(memos.arrivedBody).mockReset();
  });
}

describe("書く", () => {
  it("入力したら、そのメモの本文として保存する", async () => {
    await shown("本文");
    await userEvent.fill(input, "新しい本文");
    expect(memos.updateBody).toHaveBeenLastCalledWith(ID, "新しい本文");
  });

  it("本文から離れたことを伝える", async () => {
    await shown("本文");
    await userEvent.click(input);
    expect(memos.blurBody).not.toHaveBeenCalled();
    await leave();
    expect(memos.blurBody).toHaveBeenCalledWith(ID);
  });

  it("変換を始めたこと・終えたことを伝える(変換中は、ほかで変わった本文を出さないため)", async () => {
    await shown("本文");
    await userEvent.click(input);
    expect(memos.startConversion).not.toHaveBeenCalled();
    await startComposing("にほ");
    expect(memos.startConversion).toHaveBeenCalledExactlyOnceWith(ID);
    expect(memos.endConversion).not.toHaveBeenCalled();
    await commitComposition("日本");
    expect(memos.endConversion).toHaveBeenCalledExactlyOnceWith(ID);
  });

  it("カーソルがある間にほかの端末やタブで本文が変わったら、カーソルを元の所に残し、続きを隠さない", async () => {
    const { changeTo } = await shown("本文");
    await input.click();
    textarea().setSelectionRange(1, 1);
    await changeTo("本文\n続き\n終わり");
    expect(textarea().value).toBe("本文\n続き\n終わり");
    expect([textarea().selectionStart, textarea().selectionEnd]).toEqual([1, 1]);
    expect(textarea().clientHeight).toBeGreaterThanOrEqual(textarea().scrollHeight);
  });

  it("ほかの所を押して離れたら、押し終えてから離れたことを伝える(届いた本文が出て、押した物がずれないように)", async () => {
    await shown("本文");
    await userEvent.click(input);
    const outside = document.body.appendChild(document.createElement("button"));
    onTestFinished(() => outside.remove());
    outside.textContent = "外";
    const calledAt: number[] = [];
    outside.addEventListener("pointerup", () =>
      calledAt.push(vi.mocked(memos.blurBody).mock.calls.length),
    );
    await userEvent.click(outside);
    expect(calledAt).toEqual([0]);
    expect(memos.blurBody).toHaveBeenCalledExactlyOnceWith(ID);
  });

  it("変換中にほかの所を押したら、押し終えてから変換を終えたことを伝える(届いた本文が出て、押した物がずれないように)", async () => {
    await shown("本文");
    await userEvent.click(input);
    await startComposing("にほ");
    const outside = document.body.appendChild(document.createElement("button"));
    onTestFinished(() => outside.remove());
    outside.textContent = "外";
    const calledAt: number[] = [];
    outside.addEventListener("pointerup", () =>
      calledAt.push(vi.mocked(memos.endConversion).mock.calls.length),
    );
    await userEvent.click(outside);
    expect(calledAt).toEqual([0]);
    expect(memos.endConversion).toHaveBeenCalledExactlyOnceWith(ID);
  });

  it("カードが消えるときも、離れたことを伝える(選んだまま消えても blur を出さないブラウザがあるため)", async () => {
    const { unmount } = await shown("本文");
    unmount();
    expect(memos.blurBody).toHaveBeenCalledExactlyOnceWith(ID);
  });
});

it("枠の線は、いつもの線。選んでいる間は、選んでいる所の枠にする(書く欄と同じ。入力欄には枠線がないため)", async () => {
  await shown("本文");
  const card = page.getByRole("article").element();
  expect(getComputedStyle(card).borderTopColor).toBe(lineColor());
  expect(hasSelectedFrame(card)).toBe(false);
  textarea().focus();
  expect(hasSelectedFrame(card)).toBe(true);
});

describe("カードの空いた所を押す", () => {
  // カードの空いた所(本文の外の、内側の余白。左上の角の近く)
  function blank() {
    return page.getByRole("article");
  }
  const corner = { position: { x: 4, y: 4 } };

  it("本文を書けるようにし、本文の終わりにカーソルを置く", async () => {
    await shown("買い物\n牛乳");
    await userEvent.click(blank(), corner);
    await expect.element(input).toHaveFocus();
    expect([textarea().selectionStart, textarea().selectionEnd]).toEqual([6, 6]);
  });

  it("書いている間に押しても、本文から離れず、カーソルも動かさない", async () => {
    await shown("買い物\n牛乳");
    await userEvent.click(input);
    textarea().setSelectionRange(1, 1);
    await userEvent.click(blank(), corner);
    await expect.element(input).toHaveFocus();
    expect(textarea().selectionStart).toBe(1);
  });

  it("空にして書いている間に押しても、カードを消さない(離れていないため)", async () => {
    await shown("本文");
    await userEvent.fill(input, "");
    await userEvent.click(blank(), corner);
    expect(memos.deleteForever).not.toHaveBeenCalled();
    await expect.element(input).toHaveFocus();
  });

  it("ボタンを押したときは、本文を選ばない(ボタンの働きだけにする)", async () => {
    await shown("本文");
    await userEvent.click(deleteButton);
    await expect.element(input).not.toHaveFocus();
  });
});

// 使っていると伝えている(memos.useCard)メモの ID を返す関数
function watchUse(): () => string[] {
  const uses = new Set<{ id: string }>();
  vi.mocked(memos.useCard).mockImplementation((id) => {
    const use = { id };
    uses.add(use);
    return () => uses.delete(use);
  });
  onTestFinished(() => void vi.mocked(memos.useCard).mockReset());
  return () => Array.from(uses, ({ id }) => id);
}

it("カードを選んでいる間、そのカードを使っていることを伝える", async () => {
  const inUse = watchUse();
  await shown("本文");
  expect(inUse()).toEqual([]);
  await userEvent.click(input);
  await userEvent.type(input, "あい");
  expect(inUse()).toEqual([ID]);
  // 打つたびに持ち直さない
  expect(memos.useCard).toHaveBeenCalledOnce();
  await leave();
  expect(inUse()).toEqual([]);
});

describe("空にしたとき", () => {
  it("空(空白・改行だけ)にして入力欄から離れたら、ゴミ箱に入れずに完全に削除する", async () => {
    await shown("本文");
    await userEvent.fill(input, " \n ");
    await leave();
    expect(memos.deleteForever).toHaveBeenCalledExactlyOnceWith(ID);
  });

  it("消したら、読み上げに伝える(離れた先を読むだけでは、分からないため)", async () => {
    await render(Announcer);
    await shown("本文");
    await userEvent.fill(input, " \n ");
    await expectAnnounced("空のメモを削除しました。", leave);
  });

  it("入力中は消さない(全部消して書き直す途中で、カードが消えないように)", async () => {
    await shown("本文");
    await userEvent.fill(input, " \n ");
    expect(memos.deleteForever).not.toHaveBeenCalled();
  });

  it("入力欄から離れずに画面を閉じても、消す", async () => {
    await shown("本文");
    await userEvent.fill(input, " \n ");
    closePage();
    expect(memos.deleteForever).toHaveBeenCalledExactlyOnceWith(ID);
  });

  it("選んでいないカードは、空でも、画面を閉じたときに消さない(離れたときと同じく、書いていたカードだけを片付ける)", async () => {
    await shown(" ");
    closePage();
    expect(memos.deleteForever).not.toHaveBeenCalled();
  });

  it("画像があれば、本文を空にして離れても、閉じても消さない(画像だけのメモ)", async () => {
    await shown("本文", { images: [memoImage("i")] });
    await userEvent.fill(input, " \n ");
    await leave();
    closePage();
    expect(memos.deleteForever).not.toHaveBeenCalled();
  });

  it("変換中にほかで本文が届いていたら(まだ出していない)、離れても、閉じても消さない(届いた本文ごと消さないように)", async () => {
    await shown("本文");
    await userEvent.fill(input, " \n ");
    arrived("ほかの端末の本文");
    await leave();
    closePage();
    expect(memos.deleteForever).not.toHaveBeenCalled();
  });

  it("ほかの端末やタブで空にしたメモは、離れても、閉じても消さない(そこで書き直している途中かもしれないため)", async () => {
    emptiedElsewhere();
    const { changeTo } = await shown("本文");
    await userEvent.click(input);
    await changeTo("");
    closePage();
    await leave();
    expect(memos.deleteForever).not.toHaveBeenCalled();
  });

  it("空でなければ、離れても消さない", async () => {
    await shown("本文");
    await userEvent.click(input);
    await leave();
    expect(memos.deleteForever).not.toHaveBeenCalled();
  });

  describe("カードが消えたとき", () => {
    beforeEach(resetRoute);

    it("選んだまま、戻る・進むで画面が替わって消えたら、消す", async () => {
      // カードごと選んでいた所が消えるのを確かめるため
      allowFocusLoss();
      const { unmount } = await shown("本文");
      await userEvent.fill(input, " \n ");
      fakeRoute.current = TRASH;
      unmount();
      await queuedDone();
      expect(memos.deleteForever).toHaveBeenCalledExactlyOnceWith(ID);
    });

    it("画面が替わって消したときも、読み上げに伝える", async () => {
      allowFocusLoss();
      await render(Announcer);
      const { unmount } = await shown("本文");
      await userEvent.fill(input, " \n ");
      fakeRoute.current = TRASH;
      await expectAnnounced("空のメモを削除しました。", async () => unmount());
    });

    it("選んだままでも、画面が替わらずに消えたら(ゴミ箱に入れた・ほかで消された・移された)、消さない", async () => {
      allowFocusLoss();
      const { unmount } = await shown("本文");
      await userEvent.fill(input, " \n ");
      unmount();
      await queuedDone();
      expect(memos.deleteForever).not.toHaveBeenCalled();
    });

    it("選んだまま画面が替わって消えても、ほかで本文が届いていれば(まだ出していない)消さない", async () => {
      allowFocusLoss();
      const { unmount } = await shown("本文");
      await userEvent.fill(input, " \n ");
      arrived("ほかの端末の本文");
      fakeRoute.current = TRASH;
      unmount();
      await queuedDone();
      expect(memos.deleteForever).not.toHaveBeenCalled();
    });

    it("画面が替わっても、空でなければ消さない", async () => {
      allowFocusLoss();
      const { unmount } = await shown("本文");
      await userEvent.click(input);
      fakeRoute.current = TRASH;
      unmount();
      await queuedDone();
      expect(memos.deleteForever).not.toHaveBeenCalled();
    });

    it("選んでいないカードは、空でも、画面が替わって消えたときに消さない", async () => {
      const { unmount } = await shown(" ");
      fakeRoute.current = TRASH;
      unmount();
      await queuedDone();
      expect(memos.deleteForever).not.toHaveBeenCalled();
    });
  });
});

describe("画像を付ける・外す", () => {
  const attachButton = page.getByRole("button", { name: "画像を添付" });
  const fileInput = page.getByLabelText("添付する画像のファイル");
  const removeButton = (n: number) => page.getByRole("button", { name: `画像${n}を削除` });

  // 添付していると、画像の枠の回る印で出しているか
  const attachingShown = () =>
    page
      .getByRole("list", { name: "添付した画像", includeHidden: true })
      .elements()
      .some((list) => spinner(list) !== null);

  // 付け足した画像として memos.addImages に渡したものの名前(中身の頭)。call は何回目の呼び出しか(0から。省くと最後)
  async function addedNames(
    call = vi.mocked(memos.addImages).mock.calls.length - 1,
  ): Promise<string[]> {
    const [, images] = vi.mocked(memos.addImages).mock.calls[call];
    return Promise.all(images.map(nameOf));
  }

  it("「×」の押せる所は、本文の欄にも、隣の画像にも、画像の真ん中(押すと拡大する所)にも掛からない", async () => {
    await shown("本文", { images: [memoImage("i1"), memoImage("i2")] });
    await userEvent.click(input);
    await expect.element(removeButton(1)).toBeVisible();
    const hit = (x: number, y: number) => document.elementFromPoint(x, y);
    const zoom = (n: number) =>
      page
        .getByRole("button", { name: new RegExp(`の画像${n}を拡大表示$`) })
        .element()
        .getBoundingClientRect();
    const [first, second] = [zoom(1), zoom(2)];
    // 1枚目の右上の角の、すぐ上(本文の欄の下の端)と、すぐ右(2枚目の左の端)
    const body = textarea().getBoundingClientRect();
    expect(hit(first.right - 4, body.bottom - 1)).toBe(textarea());
    expect(hit(second.left + 1, first.top + 4)).toBe(
      page.getByRole("button", { name: /の画像2を拡大表示$/ }).element(),
    );
    // 1枚目の真ん中
    expect(hit(first.left + first.width / 2, first.top + first.height / 2)).toBe(
      page.getByRole("button", { name: /の画像1を拡大表示$/ }).element(),
    );
  });

  it("選ぶまでは「画像を添付」も「×」も出さず、本文を選ぶと出し、カードから離れたら隠す", async () => {
    await shown("本文", { images: [memoImage("i1")] });
    await expect.element(attachButton).not.toBeInTheDocument();
    await expect.element(removeButton(1)).not.toBeInTheDocument();

    await userEvent.click(input);
    await expect.element(attachButton).toBeInTheDocument();
    await expect.element(removeButton(1)).toBeInTheDocument();

    await leave();
    await expect.element(attachButton).not.toBeInTheDocument();
    await expect.element(removeButton(1)).not.toBeInTheDocument();
  });

  it("選んだ画像を縮め終えたら、選んだ順にメモに付け足す", async () => {
    await shown("本文");
    await userEvent.click(input);
    await userEvent.upload(fileInput, [imageFile("a"), imageFile("b")]);
    await expect.poll(() => memos.addImages).toHaveBeenCalledOnce();
    expect(vi.mocked(memos.addImages).mock.lastCall![0]).toBe(ID);
    expect(await addedNames()).toEqual(["a", "b"]);
  });

  it("本文に画像を貼ると、縮め終えたらメモに付け足す", async () => {
    await shown("本文");
    expect(paste(await input.element(), [imageFile("a")])).toBe(true);
    await expect.poll(() => memos.addImages).toHaveBeenCalledOnce();
    expect(await addedNames()).toEqual(["a"]);
  });

  it("選んでいないカードにも、画像のファイルを落とすと付け足す。持って来ている間は点線で囲む", async () => {
    await shown("本文");
    const card = page.getByRole("article");
    drag(await card.element(), "dragenter", [imageFile("a")]);
    await expect.poll(() => dropOutlined(card.element())).toBe(true);
    dropFiles(await card.element(), [imageFile("a")]);
    await expect.poll(() => memos.addImages).toHaveBeenCalledOnce();
    expect(await addedNames()).toEqual(["a"]);
    await expect.poll(() => dropOutlined(card.element())).toBe(false);
  });

  it("選んでいないカードに落としても、添付していることを読み上げる(読み上げの囲みは、画像を添付のボタンと一緒に出さず、前から置いておく)", async () => {
    const { promise, resolve: finish } = heldImage();
    vi.mocked(resizeImage).mockReturnValueOnce(promise);
    await shown("本文");
    await expect.element(attachButton).not.toBeInTheDocument();
    const region = page.getByRole("status").element();
    dropFiles(await page.getByRole("article").element(), [imageFile("a")]);
    await expect.element(attachButton).toBeInTheDocument();
    await expect.element(page.getByRole("status")).not.toBeEmptyDOMElement();
    expect(page.getByRole("status").element()).toBe(region);
    finish(resized("a"));
    await expect.poll(() => memos.addImages).toHaveBeenCalledOnce();
  });

  it("続けて貼ると、貼った順に1回ずつ付け足す(先の分を付けるときに、後の分を持っていかない)", async () => {
    await shown("本文");
    const textarea = await input.element();
    paste(textarea, [imageFile("a")]);
    paste(textarea, [imageFile("b")]);
    await expect.poll(() => memos.addImages).toHaveBeenCalledTimes(2);
    expect([await addedNames(0), await addedNames(1)]).toEqual([["a"], ["b"]]);
  });

  it(`もう添付した画像と合わせて上限(${MAX_IMAGES}枚)を数え、超えた分は付けずにそう伝える`, async () => {
    const images = Array.from({ length: MAX_IMAGES - 1 }, (_, i) => memoImage(`i${i}`));
    await shown("本文", { images });
    await userEvent.click(input);
    await userEvent.upload(fileInput, [imageFile("a"), imageFile("b")]);
    await expect.poll(() => memos.addImages).toHaveBeenCalledOnce();
    // 1枚だけ付けたことで、添付した枚数を渡していると分かる。知らせの文は attachments のテストで確かめている
    expect(await addedNames()).toEqual(["a"]);
    await expect.element(imageErrors).toBeInTheDocument();
  });

  it("続けて付け足すと、先の分を付けた後の枚数で上限を数える(カードに渡したメモが、まだ古いままでも)", async () => {
    await shown("本文", {
      images: Array.from({ length: MAX_IMAGES - 2 }, (_, i) => memoImage(`i${i}`)),
    });
    // 先の分を付けると、メモの枚数はすぐ増えるが、カードには渡し直さない
    vi.mocked(memos.addImages).mockImplementationOnce(async () => {
      vi.mocked(memos.imageCount).mockReturnValue(MAX_IMAGES - 1);
      return 0;
    });
    const textarea = await input.element();
    paste(textarea, [imageFile("a")]);
    paste(textarea, [imageFile("b"), imageFile("c")]);
    await expect.poll(() => memos.addImages).toHaveBeenCalledTimes(2);
    expect(await addedNames(1)).toEqual(["b"]);
    await expect.element(imageErrors).toMatchTextContent("超えた1枚は");
  });

  it("縮めている間にほかで画像が付いて、付けられなくなった枚数も伝える", async () => {
    vi.mocked(memos.addImages).mockResolvedValueOnce(2);
    await shown("本文");
    paste(await input.element(), [imageFile("a"), imageFile("b"), imageFile("c")]);
    await expect.element(imageErrors).toMatchTextContent("超えた2枚は");
  });

  it("付け足した後に端末に保存できなかった画像を、名前を添えて伝える", async () => {
    await shown("本文");
    await userEvent.click(input);
    await userEvent.upload(fileInput, [imageFile("a"), imageFile("b")]);
    await expect.poll(() => memos.addImages).toHaveBeenCalledOnce();
    const [, images, onUnsaved] = vi.mocked(memos.addImages).mock.lastCall!;
    onUnsaved!([images[0]]);
    // 知らせの文は attachments のテストで確かめている。ここは、保存できなかった画像の名前を伝えているか
    await expect.element(imageErrors).toBeInTheDocument();
    expect(imageErrors.element().textContent).toContain("a:");
    expect(imageErrors.element().textContent).not.toContain("b:");
  });

  it("付け足した画像を端末に保存できなければ、付けたとは伝えない", async () => {
    await shown("本文");
    vi.mocked(memos.addImages).mockImplementationOnce(async (_, images, onUnsaved) => {
      onUnsaved!(images);
      return 0;
    });
    paste(await input.element(), [imageFile("a")]);
    await expect.element(imageErrors).toBeInTheDocument();
    await quietPeriod();
    expect(page.getByRole("status").element().textContent).toBe("");
  });

  it("一部だけ端末に保存できたら、付いた枚数だけを伝える", async () => {
    await shown("本文");
    vi.mocked(memos.addImages).mockImplementationOnce(async (_, images, onUnsaved) => {
      onUnsaved!([images[0]]);
      return 0;
    });
    paste(await input.element(), [imageFile("a"), imageFile("b"), imageFile("c")]);
    await expect.element(page.getByRole("status")).toHaveTextContent("画像を2枚添付しました。");
  });

  it("まだ一覧に出していない画像があれば、空のまま離れても消さない(端末に書き直している間)", async () => {
    await shown("");
    vi.mocked(memos.imageCount).mockReturnValue(1);
    await userEvent.click(input);
    await leave();
    await quietPeriod();
    expect(memos.deleteForever).not.toHaveBeenCalled();
  });

  describe("本文が空で、付け足した画像を端末に保存できずに空になったとき", () => {
    beforeEach(resetRoute);

    // 本文が空のカードに画像を付け足し、memos が端末に書いている途中にする。返すのは、書けずに終える関数
    async function attachToEmpty() {
      const { unmount } = await shown("");
      const { opened, open } = gate();
      vi.mocked(memos.addImages).mockReturnValueOnce(opened.then(() => 0));
      await userEvent.click(input);
      await userEvent.upload(fileInput, [imageFile("a")]);
      await expect.poll(() => memos.addImages).toHaveBeenCalledOnce();
      return { emptied: open, unmount };
    }

    it("もう離れていたら、消す(離れたときは、まだ書いている途中で、消さなかったため)", async () => {
      const { emptied } = await attachToEmpty();
      await leave();
      expect(memos.deleteForever).not.toHaveBeenCalled();
      emptied();
      await expect.poll(() => memos.deleteForever).toHaveBeenCalledExactlyOnceWith(ID);
    });

    it("ほかの端末やタブで空にしたメモなら、もう離れていても消さず、付けられなかった訳をカードに出す", async () => {
      emptiedElsewhere();
      const { emptied } = await attachToEmpty();
      await leave();
      const [, images, onUnsaved] = vi.mocked(memos.addImages).mock.lastCall!;
      onUnsaved!(images);
      emptied();
      await expect.element(imageErrors).toBeInTheDocument();
      await quietPeriod();
      expect(memos.deleteForever).not.toHaveBeenCalled();
      expect(told).not.toHaveBeenCalled();
    });

    it("離れた後に消すときは、付けられなかった訳を、カードが消えた後にも残る知らせで伝える", async () => {
      const { emptied } = await attachToEmpty();
      await leave();
      const [, images, onUnsaved] = vi.mocked(memos.addImages).mock.lastCall!;
      onUnsaved!(images);
      emptied();
      await expect
        .poll(() => told)
        .toHaveBeenCalledExactlyOnceWith(
          ID,
          "空のメモ",
          expect.stringContaining("端末に保存できなかったため"),
        );
    });

    it("離れた後に消したときも、読み上げに伝える", async () => {
      await render(Announcer);
      const { emptied } = await attachToEmpty();
      await leave();
      await expectAnnounced("空のメモを削除しました。", async () => emptied());
    });

    it("まだ選んでいれば、消さない(離れたときに消す)", async () => {
      const { emptied } = await attachToEmpty();
      emptied();
      await quietPeriod();
      expect(memos.deleteForever).not.toHaveBeenCalled();
      await leave();
      expect(memos.deleteForever).toHaveBeenCalledExactlyOnceWith(ID);
    });

    it("アプリがカードを止めて(inert)、選択をほかへ移していても、離れたのではないため、消さない", async () => {
      const { emptied } = await attachToEmpty();
      const place = page.getByRole("article").element().parentElement!;
      const outside = focusStandIn();
      textarea().focus();
      place.inert = true;
      outside.focus();
      await queuedDone();
      emptied();
      await quietPeriod();
      expect(memos.deleteForever).not.toHaveBeenCalled();
      place.inert = false;
    });

    it("ほかの画像を縮めている途中なら、縮め終えてから確かめる(消すと、縮め終えた画像を黙って捨てるため)", async () => {
      const { emptied } = await attachToEmpty();
      const { promise, reject } = heldImage();
      vi.mocked(resizeImage).mockReturnValueOnce(promise);
      dropFiles(page.getByRole("article").element(), [imageFile("b.heic")]);
      await leave();
      emptied();
      await quietPeriod();
      expect(memos.deleteForever).not.toHaveBeenCalled();

      reject(new UnreadableImageError());
      await expect.poll(() => memos.deleteForever).toHaveBeenCalledExactlyOnceWith(ID);
    });

    it("離れた後に落としたほかの画像を縮めている途中でも、縮め終えてから確かめる", async () => {
      const { emptied } = await attachToEmpty();
      await leave();
      const { promise, reject } = heldImage();
      vi.mocked(resizeImage).mockReturnValueOnce(promise);
      dropFiles(page.getByRole("article").element(), [imageFile("b.heic")]);
      emptied();
      await expect.poll(() => resizeImage).toHaveBeenCalledTimes(2);
      expect(memos.deleteForever).not.toHaveBeenCalled();
      reject(new UnreadableImageError());
      await expect.poll(() => memos.deleteForever).toHaveBeenCalledExactlyOnceWith(ID);
    });

    it("選んだまま、戻る・進むで画面が替わって消えた後なら、消す", async () => {
      allowFocusLoss();
      const { emptied, unmount } = await attachToEmpty();
      fakeRoute.current = TRASH;
      unmount();
      await queuedDone();
      expect(memos.deleteForever).not.toHaveBeenCalled();
      emptied();
      await expect.poll(() => memos.deleteForever).toHaveBeenCalledExactlyOnceWith(ID);
    });

    it("画面が替わって消えた後、元の画面に戻っていても、消す", async () => {
      allowFocusLoss();
      const { emptied, unmount } = await attachToEmpty();
      const before = fakeRoute.current;
      fakeRoute.current = TRASH;
      unmount();
      await queuedDone();
      fakeRoute.current = before;
      emptied();
      await expect.poll(() => memos.deleteForever).toHaveBeenCalledExactlyOnceWith(ID);
    });

    it("画面が替わって消えた後、戻って、同じメモの新しいカードを選んでいれば、消さない", async () => {
      allowFocusLoss();
      const { emptied, unmount } = await attachToEmpty();
      fakeRoute.current = TRASH;
      unmount();
      await queuedDone();
      await shown("");
      await userEvent.click(input);
      emptied();
      await quietPeriod();
      expect(memos.deleteForever).not.toHaveBeenCalled();
    });

    it("画面が替わらずに消えた後なら(ゴミ箱に入れた等)、消さない", async () => {
      allowFocusLoss();
      const { emptied, unmount } = await attachToEmpty();
      unmount();
      await queuedDone();
      emptied();
      await quietPeriod();
      expect(memos.deleteForever).not.toHaveBeenCalled();
    });
  });

  it("「×」を押すと、その画像を外す。押しても本文を選んだまま(続けて外せるように)", async () => {
    await shown("本文", { images: [memoImage("i1"), memoImage("i2")] });
    await userEvent.click(input);
    await userEvent.click(removeButton(2));
    expect(memos.removeImage).toHaveBeenCalledExactlyOnceWith(ID, "i2");
    await expect.element(input).toHaveFocus();
    expect(focusUndoRemove).not.toHaveBeenCalled();
  });

  it("キーボードで「×」を押して外したら、隣の画像の「×」、なくなったら本文を選び(「元に戻す」から戻る所)、その後に「元に戻す」を選ぶ", async () => {
    await shown("本文", { images: [memoImage("i1"), memoImage("i2")] });
    await userEvent.click(input);
    removeButton(1).element().focus();
    await userEvent.keyboard("{Enter}");
    // 残った画像が1枚目になる
    await expect.element(removeButton(1)).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(input).toHaveFocus();
    expect(memos.removeImage).toHaveBeenCalledTimes(2);
    expect(focusUndoRemove).toHaveBeenCalledTimes(2);
  });

  it("画像を外して空になったメモは、離れたら、画像ごとゴミ箱に入れる(完全には消さない)", async () => {
    vi.mocked(memos.trashEmptied).mockReturnValueOnce(true);
    await shown("", { images: [memoImage("i1")] });
    await userEvent.click(input);
    await userEvent.click(removeButton(1));
    // カードの中にいる間は、そのまま
    expect(memos.trashEmptied).not.toHaveBeenCalled();
    await leave();
    // 出た「元に戻す」から Esc で離れたときのため、先に隣を覚えておく
    expect(rememberNeighbor).toHaveBeenCalledExactlyOnceWith(textarea());
    expect(memos.trashEmptied).toHaveBeenCalledExactlyOnceWith(ID);
    expect(memos.deleteForever).not.toHaveBeenCalled();
    // ゴミ箱に移動したことは、画面の下の知らせが伝える(削除したとは言わない)
    expect(announce).not.toHaveBeenCalled();
  });

  it("画像を外して空になったメモに、差し替える画像を付けられなかったら、ゴミ箱に入れたメモの名前で、そう伝える", async () => {
    const { promise, reject } = heldImage();
    vi.mocked(resizeImage).mockReturnValueOnce(promise);
    await shown("", { images: [memoImage("i1")] });
    vi.mocked(memos.trashEmptied).mockImplementationOnce(() => {
      memos.trashed = [makeMemo(ID, "", { images: [memoImage("i1")] })];
      return true;
    });
    await userEvent.click(input);
    await userEvent.click(removeButton(1));
    await userEvent.upload(fileInput, [imageFile("b.heic")]);
    await leave();
    reject(new UnreadableImageError());
    await expect
      .poll(() => told)
      .toHaveBeenCalledExactlyOnceWith(ID, "画像だけのメモ", expect.stringContaining("b.heic"));
  });

  it("スマホでは、キーボードで最後の画像を外したら、「画像を添付」を選ぶ(カードから離れず、差し替えられるように)", async () => {
    fakeTouchPointer();
    await shown("", { images: [memoImage("i1")] });
    await userEvent.click(input);
    removeButton(1).element().focus();
    await userEvent.keyboard("{Enter}");
    await queuedDone();
    await expect.element(page.getByRole("button", { name: "画像を添付" })).toHaveFocus();
  });

  it("選んですぐ、付ける画像の枠を出し、全部を縮め終えるまで減らさない(一緒に選んだ画像は、まとめて付くため)", async () => {
    const first = heldImage();
    const second = heldImage();
    vi.mocked(resizeImage).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    await shown("本文");
    await userEvent.click(input);
    await userEvent.upload(fileInput, [imageFile("a"), imageFile("b")]);
    const slots = page
      .getByRole("list", { name: "添付した画像", includeHidden: true })
      .getByRole("listitem", { includeHidden: true });
    await expect.poll(() => slots.all()).toHaveLength(2);
    first.resolve(resized("a"));
    await expect.poll(() => resizeImage).toHaveBeenCalledTimes(2);
    expect(slots.all()).toHaveLength(2);
    second.resolve(resized("b"));
    // 渡したメモは変わらないため、付いた画像はここには出ない
    await expect.poll(() => slots.all()).toHaveLength(0);
  });

  it("付けた画像を端末に書き終えて出すまで、枠と回る印を残し、出しても下の物を動かさない", async () => {
    const { change } = await shown("本文");
    const { opened, open } = gate();
    vi.mocked(memos.addImages).mockImplementationOnce(async (_, images) => {
      vi.mocked(memos.hiddenImageCount).mockReturnValue(images.length);
      await opened;
      return 0;
    });
    onTestFinished(() => void vi.mocked(memos.hiddenImageCount).mockReset());
    const { promise, resolve: finish } = heldImage();
    vi.mocked(resizeImage).mockReturnValueOnce(promise);
    await userEvent.click(input);
    const buttonTop = () => attachButton.element().getBoundingClientRect().top;
    const before = buttonTop();
    await userEvent.upload(fileInput, [imageFile("a")]);
    await expect.poll(attachingShown).toBe(true);
    const reserved = buttonTop();
    expect(reserved).toBeGreaterThan(before);

    finish(resized("a"));
    await expect.poll(() => memos.addImages).toHaveBeenCalledOnce();
    await nextFrame();
    expect(attachingShown()).toBe(true);
    expect(buttonTop()).toBe(reserved);

    vi.mocked(memos.hiddenImageCount).mockReturnValue(0);
    await change({ images: [memoImage("added")] });
    open();
    await expect.poll(attachingShown).toBe(false);
    expect(buttonTop()).toBe(reserved);
  });

  it("縮めている途中は、カードから離れても添付していると出す。縮め終えたら付け足して、表示を消す", async () => {
    const { promise, resolve: finish } = heldImage();
    vi.mocked(resizeImage).mockReturnValueOnce(promise);
    await shown("本文");
    await userEvent.click(input);
    await userEvent.upload(fileInput, [imageFile("a")]);
    await leave();
    expect(attachingShown()).toBe(true);
    // 知らせの文は AttachStatus のテストで確かめている
    await expect.element(page.getByRole("status")).not.toBeEmptyDOMElement();

    finish(resized("a"));
    await expect.poll(() => memos.addImages).toHaveBeenCalledOnce();
    await expect.element(attachButton).not.toBeInTheDocument();
  });

  describe("縮めている途中に、「画像を添付」の横に出す回る印", () => {
    // 画像の枠の外に出している、回る印
    const marks = () =>
      spinners(page.getByRole("article").element()).filter((mark) => !mark.closest("ul"));
    const cardHeight = () => page.getByRole("article").element().getBoundingClientRect().height;
    const pass = (ms: number) => {
      vi.advanceTimersByTime(ms);
      flushSync();
    };
    // 選んだカードで、縮め始めた所
    async function startAttaching(count: number) {
      const { promise, resolve } = heldImage();
      vi.mocked(resizeImage).mockReturnValueOnce(promise);
      await shown("本文", { images: Array.from({ length: count }, (_, i) => memoImage(`i${i}`)) });
      await userEvent.click(input);
      await userEvent.upload(fileInput, [imageFile("a")]);
      await expect.poll(attachingShown).toBe(true);
      return { finish: () => resolve(resized("a")) };
    }

    it.each([
      ["ちょうど枠の数", THUMBNAIL_SLOTS],
      ["「+N」を出す数", THUMBNAIL_SLOTS + 1],
    ])(
      "画像が%sなら、離れてしばらくすると、「画像を添付」の右に回る印を出し、付け終えたら消す。カードの高さは変えず、印の文は読み上げに出さない",
      async (_, count) => {
        const { finish } = await startAttaching(count);
        useFakeTimeouts();
        await leave();
        const before = cardHeight();
        pass(LOADING_DELAY_MS - 1);
        expect(marks()).toEqual([]);
        pass(1);
        expect(marks()).toHaveLength(1);
        const button = attachButton.element().getBoundingClientRect();
        const { x, y } = centerOf(marks()[0]);
        expect(x).toBeGreaterThan(button.right);
        expect(x).toBeLessThan(button.right + 2 * button.width);
        expect(y).toBeCloseTo(centerOf(attachButton.element()).y, 0);
        expect(cardHeight()).toBe(before);
        // 画像の枠の回る印と同じく、文字の色で出す(丸に載せた白い印は、絵の上のためのもの)
        expect(getComputedStyle(marks()[0]).color).toBe(
          getComputedStyle(page.getByRole("article").element()).color,
        );
        expect(getComputedStyle(marks()[0].parentElement!).backgroundColor).toBe(
          "rgba(0, 0, 0, 0)",
        );
        // 添付していることを伝える AttachStatus の囲みだけが、読み上げに出ている
        expect(
          page.getByText("画像を読み込んでいます…").element().closest("[aria-hidden]"),
        ).not.toBeNull();

        vi.useRealTimers();
        finish();
        await expect.poll(marks).toEqual([]);
      },
    );

    it("選んでいる間は、画像の枠に印が出るため、ボタンの横には出さない", async () => {
      // 出していれば、その時点から待ち始めるため、縮め始める前に時計を偽にする
      useFakeTimeouts();
      await startAttaching(THUMBNAIL_SLOTS + 1);
      pass(LOADING_DELAY_MS);
      expect(marks()).toEqual([]);
    });

    it("画像が枠の数より少なければ、離れても画像の枠に印が出るため、ボタンの横には出さない", async () => {
      await startAttaching(THUMBNAIL_SLOTS - 1);
      useFakeTimeouts();
      await leave();
      pass(LOADING_DELAY_MS);
      expect(attachingShown()).toBe(true);
      expect(marks()).toEqual([]);
    });
  });

  it("キーボードで「画像を添付」を押して選んでも、縮めている間に離れた扱いにしない(本文が空でも消さずに、付け足す)", async () => {
    const { promise, resolve: finish } = heldImage();
    vi.mocked(resizeImage).mockReturnValueOnce(promise);
    await shown("");
    await userEvent.click(input);
    (attachButton.element() as HTMLButtonElement).focus();
    await userEvent.upload(fileInput, [imageFile("a")]);
    await expect.poll(() => resizeImage).toHaveBeenCalledOnce();
    // 押せないボタンから選択が外れるのは、次に描くときのため、しばらく待つ
    await quietPeriod();
    expect(memos.deleteForever).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(attachButton.element());

    finish(resized("a"));
    await expect.poll(() => memos.addImages).toHaveBeenCalledOnce();
  });

  it("本文が空で、縮めている途中に離れても、消さずに付け足す(消すと、縮め終えた画像を黙って捨てるため)", async () => {
    const { promise, resolve: finish } = heldImage();
    vi.mocked(resizeImage).mockReturnValueOnce(promise);
    await shown("");
    await userEvent.click(input);
    await userEvent.upload(fileInput, [imageFile("a")]);
    await leave();
    expect(memos.deleteForever).not.toHaveBeenCalled();

    finish(resized("a"));
    await expect.poll(() => memos.addImages).toHaveBeenCalledOnce();
    expect(await addedNames()).toEqual(["a"]);
    expect(memos.deleteForever).not.toHaveBeenCalled();
  });

  it("縮めている途中に離れ、縮められずに空のままなら、縮め終えたときに消す", async () => {
    const { promise, reject } = heldImage();
    vi.mocked(resizeImage).mockReturnValueOnce(promise);
    await shown("");
    await userEvent.click(input);
    await userEvent.upload(fileInput, [imageFile("a.heic")]);
    await leave();
    expect(memos.deleteForever).not.toHaveBeenCalled();

    reject(new UnreadableImageError());
    await expect.poll(() => memos.deleteForever).toHaveBeenCalledExactlyOnceWith(ID);
    // カードに出す間もなく消えるため、消えた後にも残る知らせで伝える。画面に出している知らせは消さない
    expect(told).toHaveBeenCalledExactlyOnceWith(
      ID,
      "空のメモ",
      expect.stringContaining("a.heic: 対応していない形式"),
    );
    expect(announce).toHaveBeenCalledExactlyOnceWith("空のメモを削除しました。", {
      background: true,
    });
  });

  it("もう見せた知らせは、空にして離れたときに、カードが消えても繰り返さない", async () => {
    vi.mocked(resizeImage).mockRejectedValueOnce(new UnreadableImageError());
    await shown("本文");
    await userEvent.click(input);
    await userEvent.upload(fileInput, [imageFile("a.heic")]);
    await expect.element(imageErrors).toBeInTheDocument();
    await userEvent.fill(input, "");
    await leave();
    expect(memos.deleteForever).toHaveBeenCalledExactlyOnceWith(ID);
    expect(told).not.toHaveBeenCalled();
  });

  it("縮めている途中に離れても、縮め終える前にカードに戻っていれば、空でも消さない", async () => {
    const { promise, reject } = heldImage();
    vi.mocked(resizeImage).mockReturnValueOnce(promise);
    await shown("");
    await userEvent.click(input);
    await userEvent.upload(fileInput, [imageFile("a.heic")]);
    await leave();
    await userEvent.click(input);

    reject(new UnreadableImageError());
    await expect.element(imageErrors).toBeInTheDocument();
    await quietPeriod();
    expect(memos.deleteForever).not.toHaveBeenCalled();
  });

  it("付けられなかった画像は付け足さず、知らせはカードから離れても出したまま", async () => {
    vi.mocked(resizeImage).mockRejectedValueOnce(new UnreadableImageError());
    await shown("本文");
    await userEvent.click(input);
    await userEvent.upload(fileInput, [imageFile("a.heic")]);
    // 知らせの文は attachments のテストで確かめている
    await expect.element(imageErrors).toBeInTheDocument();
    await leave();
    await expect.element(attachButton).not.toBeInTheDocument();
    await expect
      .element(imageErrors)
      .toHaveTextContent("a.heic: 対応していない形式か、壊れたファイルです。");
    expect(memos.addImages).not.toHaveBeenCalled();
  });

  describe("付け足した枚数の読み上げ", () => {
    // 知らせは2つとも読み上げの囲みに出るが、付けられなかった方は alert
    const spoken = page.getByRole("status");

    it("縮めている間にほかで画像が付いて、一部だけ付けられたら、付けられた枚数を伝える", async () => {
      vi.mocked(memos.addImages).mockResolvedValueOnce(1);
      const { promise, resolve: finish } = heldImage();
      vi.mocked(resizeImage).mockReturnValueOnce(promise);
      await shown("本文");
      paste(textarea(), [imageFile("a"), imageFile("b"), imageFile("c")]);
      await expect.element(spoken).not.toBeEmptyDOMElement();
      finish(resized("a"));
      await expect.element(spoken).toHaveTextContent("画像を2枚添付しました。");
      await expect.element(imageErrors).toMatchTextContent("超えた1枚は添付できませんでした。");
      // カードが出ていれば、カードの囲みだけが伝える
      expect(announce).not.toHaveBeenCalled();
    });

    it("1枚も付けられなければ、付けたとは伝えない", async () => {
      vi.mocked(memos.addImages).mockResolvedValueOnce(1);
      const { promise, resolve: finish } = heldImage();
      vi.mocked(resizeImage).mockReturnValueOnce(promise);
      await shown("本文");
      paste(textarea(), [imageFile("a")]);
      await expect.element(spoken).not.toBeEmptyDOMElement();
      finish(resized("a"));
      await expect.element(imageErrors).toBeInTheDocument();
      await queuedDone();
      // 待つと、伝えても、出しておく時間が過ぎて消えるため、その場で見る
      expect(spoken.element().textContent).toBe("");
    });
  });

  describe("縮めている途中にカードが消えたとき", () => {
    beforeEach(() => {
      resetRoute();
      // 選んでいる本文ごと消すため
      allowFocusLoss();
    });

    // カードを選んで画像を選び、縮めている途中にする。返すのは、カードを消し、縮め終える・縮められないことにする関数
    async function resizing(body: string) {
      const { promise, resolve, reject } = heldImage();
      vi.mocked(resizeImage).mockReturnValueOnce(promise);
      const { unmount } = await shown(body);
      await userEvent.click(input);
      await userEvent.upload(fileInput, [imageFile("a")]);
      await expect.poll(() => resizeImage).toHaveBeenCalledOnce();
      return {
        async leaveTo(route = fakeRoute.current) {
          fakeRoute.current = route;
          unmount();
          await queuedDone();
        },
        finish: () => resolve(resized("a")),
        fail: () => reject(new UnreadableImageError()),
      };
    }

    it("メモがゴミ箱の外にあれば、縮め終えたら付ける(ほかの画面へ移った・ゴミ箱に入れてから戻した等)", async () => {
      const { leaveTo, finish } = await resizing("本文");
      await leaveTo(TRASH);
      finish();
      await expect.poll(() => memos.addImages).toHaveBeenCalledOnce();
      expect(vi.mocked(memos.addImages).mock.lastCall![0]).toBe(ID);
      expect(await addedNames()).toEqual(["a"]);
      expect(told).not.toHaveBeenCalled();
      // カードの読み上げの囲みは、もうない
      expect(announce).toHaveBeenCalledExactlyOnceWith("画像を1枚添付しました。", {
        background: true,
      });
    });

    it("端末に書き終えるまで、メモを使っていることにしたまま(空にして離れたメモとして消され、画像を付ける先がなくならないように)", async () => {
      const inUse = watchUse();
      const written = Promise.withResolvers<number>();
      onTestFinished(() => written.resolve(0));
      vi.mocked(memos.addImages).mockReturnValueOnce(written.promise);
      const { leaveTo, finish } = await resizing("");
      await leaveTo(TRASH);
      expect(inUse()).toEqual([ID]);
      finish();
      await expect.poll(() => memos.addImages).toHaveBeenCalledOnce();
      expect(inUse()).toEqual([ID]);
      written.resolve(0);
      await expect.poll(inUse).toEqual([]);
    });

    it("1枚も付けられなければ(縮めている間に、ほかで上限の枚数まで付いた)、付けたとは伝えず、付けられなかったと伝える", async () => {
      vi.mocked(memos.addImages).mockResolvedValueOnce(1);
      const { leaveTo, finish } = await resizing("本文");
      await leaveTo(TRASH);
      finish();
      await expect.poll(() => told).toHaveBeenCalledOnce();
      expect(announce).not.toHaveBeenCalled();
    });

    it("メモが完全に削除されていれば、付けずに、そう伝える", async () => {
      const { leaveTo, finish } = await resizing("本文");
      memos.list = [];
      await leaveTo();
      finish();
      // 知らせの文は attachments のテストで確かめている
      await expect
        .poll(() => told)
        .toHaveBeenCalledExactlyOnceWith(ID, "「本文」", expect.stringContaining("完全に削除"));
      expect(memos.addImages).not.toHaveBeenCalled();
      await queuedDone();
      expect(announce).not.toHaveBeenCalled();
    });

    it("一部だけ付けられたら、付けたことも、付けられなかったことも伝える", async () => {
      vi.mocked(memos.addImages).mockResolvedValueOnce(1);
      const { unmount } = await shown("本文");
      paste(textarea(), [imageFile("a"), imageFile("b")]);
      unmount();
      await expect.poll(() => announce).toHaveBeenCalledOnce();
      expect(vi.mocked(announce).mock.lastCall![0]).toBe("画像を1枚添付しました。");
      expect(told).toHaveBeenCalledOnce();
    });

    it("続けて足した途中でカードが消えたら、先に付いていた分も合わせた枚数を、終わってから1度だけ伝える", async () => {
      const second = heldImage();
      vi.mocked(resizeImage)
        .mockResolvedValueOnce(resized("a"))
        .mockReturnValueOnce(second.promise);
      const { unmount } = await shown("本文");
      paste(textarea(), [imageFile("a")]);
      paste(textarea(), [imageFile("b")]);
      await expect.poll(() => memos.addImages).toHaveBeenCalledOnce();
      unmount();
      second.resolve(resized("b"));
      await expect
        .poll(() => announce)
        .toHaveBeenCalledExactlyOnceWith("画像を2枚添付しました。", { background: true });
    });

    it("続けて足した途中でメモが消えたら、先に付いていた分があっても、付けたとは伝えず、消えたことを伝える", async () => {
      const second = heldImage();
      vi.mocked(resizeImage)
        .mockResolvedValueOnce(resized("a"))
        .mockReturnValueOnce(second.promise);
      const { unmount } = await shown("本文");
      paste(textarea(), [imageFile("a")]);
      paste(textarea(), [imageFile("b")]);
      await expect.poll(() => memos.addImages).toHaveBeenCalledOnce();
      memos.list = [];
      unmount();
      second.resolve(resized("b"));
      await expect.poll(() => told).toHaveBeenCalledOnce();
      await queuedDone();
      expect(announce).not.toHaveBeenCalled();
    });

    it("続けて足した途中で、メモが一度消えてから戻ったら、消えていた間に付けられなかった分は、枚数に入れない", async () => {
      const first = heldImage();
      const second = heldImage();
      vi.mocked(resizeImage).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
      const { unmount } = await shown("本文");
      const { list } = memos;
      paste(textarea(), [imageFile("a")]);
      paste(textarea(), [imageFile("b")]);
      memos.list = [];
      unmount();
      first.resolve(resized("a"));
      await expect.poll(() => told).toHaveBeenCalledOnce();
      memos.list = list;
      second.resolve(resized("b"));
      await expect
        .poll(() => announce)
        .toHaveBeenCalledExactlyOnceWith("画像を1枚添付しました。", { background: true });
    });

    it("続けて足した途中でカードがまた出たら、消えていた間に付いた分も合わせた枚数を、終わってからカードで伝える", async () => {
      const first = heldImage();
      const second = heldImage();
      vi.mocked(resizeImage).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
      const { unmount } = await shown("本文");
      paste(textarea(), [imageFile("a")]);
      paste(textarea(), [imageFile("b")]);
      unmount();
      first.resolve(resized("a"));
      await expect.poll(() => memos.addImages).toHaveBeenCalledOnce();
      await shown("本文");
      second.resolve(resized("b"));
      await expect.element(page.getByRole("status")).toHaveTextContent("画像を2枚添付しました。");
      expect(announce).not.toHaveBeenCalled();
    });

    it("カードが消えた後に、何も選ばずにファイルを選ぶ画面を閉じても、前に付けた枚数を伝えない", async () => {
      const { unmount } = await shown("本文");
      await userEvent.click(input);
      const picker = fileInput.element() as HTMLInputElement;
      await userEvent.upload(fileInput, [imageFile("a")]);
      await expect.element(page.getByRole("status")).not.toBeEmptyDOMElement();
      unmount();
      picker.dispatchEvent(new Event("change"));
      await queuedDone();
      expect(announce).not.toHaveBeenCalled();
    });

    it("本文を空にして画面を移っても、画像が付くまでメモを消さない", async () => {
      const { leaveTo, finish } = await resizing("");
      await leaveTo(TRASH);
      expect(memos.deleteForever).not.toHaveBeenCalled();
      finish();
      await expect.poll(() => memos.addImages).toHaveBeenCalledOnce();
      expect(memos.deleteForever).not.toHaveBeenCalled();
    });

    it("本文を空にしてカードから離れた後に画面を移り、縮められなければ、空のメモを消す", async () => {
      const { leaveTo, fail } = await resizing("");
      await leave();
      await leaveTo(TRASH);
      fail();
      await expect.poll(() => memos.deleteForever).toHaveBeenCalledExactlyOnceWith(ID);
    });

    it("本文を空にして、選んだまま画面を移り、縮められなければ、空のメモを消す", async () => {
      const { leaveTo, fail } = await resizing("");
      await leaveTo(TRASH);
      fail();
      await expect.poll(() => memos.deleteForever).toHaveBeenCalledExactlyOnceWith(ID);
    });

    it("本文を空にして離れた後に、画面が替わらずにカードが消え(描画する件数から押し出された等)、縮められなければ、空のメモを消す", async () => {
      const { leaveTo, fail } = await resizing("");
      await leave();
      await leaveTo();
      fail();
      await expect.poll(() => memos.deleteForever).toHaveBeenCalledExactlyOnceWith(ID);
    });

    it("メモがゴミ箱に入ったままなら、そう伝える(戻して、付け直せるように)", async () => {
      const { leaveTo, finish } = await resizing("本文");
      memos.trashed = memos.list;
      memos.list = [];
      await leaveTo();
      finish();
      await expect
        .poll(() => told)
        .toHaveBeenCalledExactlyOnceWith(ID, "「本文」", expect.stringContaining("ゴミ箱"));
    });

    it("本文を空にして離れた後にゴミ箱に入れ、縮められなくても、ゴミ箱のメモは消さない", async () => {
      const { leaveTo, fail } = await resizing("");
      await leave();
      memos.trashed = memos.list;
      memos.list = [];
      await leaveTo();
      fail();
      await expect.poll(() => told).toHaveBeenCalledOnce();
      await quietPeriod();
      expect(memos.deleteForever).not.toHaveBeenCalled();
    });

    it.each([
      ["本文を書いて", makeMemo(ID, "書いた本文")],
      ["ほかで画像が付いて", makeMemo(ID, "", { images: [memoImage("i1")] })],
    ])(
      "縮められなくても、その間に%sいれば、消さない(前のカードに渡された、空のメモでは確かめない)",
      async (_, now) => {
        const { leaveTo, fail } = await resizing("");
        await leaveTo(TRASH);
        memos.list = [now];
        fail();
        await expect.poll(() => told).toHaveBeenCalledOnce();
        await quietPeriod();
        expect(memos.deleteForever).not.toHaveBeenCalled();
      },
    );

    describe("戻って、同じメモの新しいカードが出ているとき", () => {
      async function back() {
        const { leaveTo, finish, fail } = await resizing("");
        await leaveTo(TRASH);
        return { ...(await shown("")), finish, fail };
      }

      it("新しいカードにも、添付していると出し、縮め終えたら付ける。読み上げは、新しいカードに任せる", async () => {
        const { finish } = await back();
        await expect.poll(attachingShown).toBe(true);
        finish();
        await expect.poll(() => memos.addImages).toHaveBeenCalledOnce();
        await expect.element(attachButton).not.toBeInTheDocument();
        expect(announce).not.toHaveBeenCalled();
      });

      it("空のまま離れても、縮め終えるまで消さない(縮め終えた画像を、付けるメモがなくならないように)", async () => {
        const { finish } = await back();
        await userEvent.click(input);
        await leave();
        expect(memos.deleteForever).not.toHaveBeenCalled();
        finish();
        await expect.poll(() => memos.addImages).toHaveBeenCalledOnce();
        await quietPeriod();
        expect(memos.deleteForever).not.toHaveBeenCalled();
      });

      it("新しいカードで選んだ画像を縮めている間は、前の画像を縮められなくても消さない", async () => {
        const { fail } = await back();
        const second = heldImage();
        vi.mocked(resizeImage).mockReturnValueOnce(second.promise);
        paste(textarea(), [imageFile("b")]);
        await userEvent.click(input);
        await leave();
        fail();
        await expect.poll(() => resizeImage).toHaveBeenCalledTimes(2);
        await quietPeriod();
        expect(memos.deleteForever).not.toHaveBeenCalled();
        second.resolve(resized("b"));
        await expect.poll(() => memos.addImages).toHaveBeenCalledOnce();
        expect(await addedNames()).toEqual(["b"]);
      });

      it("縮められなければ、新しいカードに出し、選んでいれば空でも消さない(離れたときに消す)", async () => {
        const { fail } = await back();
        await userEvent.click(input);
        fail();
        await expect.element(imageErrors).toBeInTheDocument();
        await quietPeriod();
        expect(told).not.toHaveBeenCalled();
        expect(memos.deleteForever).not.toHaveBeenCalled();
        await leave();
        expect(memos.deleteForever).toHaveBeenCalledExactlyOnceWith(ID);
      });
    });

    it("ほかのメモのカードを選んでいても、縮められなければ、空のメモを消す", async () => {
      const { leaveTo, fail } = await resizing("");
      await leaveTo(TRASH);
      const empty = memos.list;
      const other = makeMemo("00000000-0000-4000-8000-000000000002", "ほか");
      await render(MemoCard, { memo: other });
      await userEvent.click(input);
      memos.list = [...empty, other];
      fail();
      await expect.poll(() => memos.deleteForever).toHaveBeenCalledExactlyOnceWith(ID);
    });
  });

  describe("ファイルを選ぶ画面を開いている間にカードが消えたとき", () => {
    // カードの、ファイルを選ぶ欄。カードが消えた後も、選んだファイルを受け取る
    async function openPicker() {
      allowFocusLoss();
      const { unmount } = await shown("本文");
      await userEvent.click(input);
      const picker = fileInput.element() as HTMLInputElement;
      return { picker, unmount };
    }

    it("メモが残っていれば(ほかの端末でカテゴリを移された等)、選んだ画像を付ける", async () => {
      const { picker, unmount } = await openPicker();
      unmount();
      pickFiles(picker, [imageFile("a")]);
      await expect.poll(() => memos.addImages).toHaveBeenCalledOnce();
      expect(await addedNames()).toEqual(["a"]);
    });

    it("同じメモの新しいカードが出ていれば、そこに添付していると出し、空のまま離れても消さずに付ける", async () => {
      const { promise, resolve: finish } = heldImage();
      vi.mocked(resizeImage).mockReturnValueOnce(promise);
      const { picker, unmount } = await openPicker();
      unmount();
      await shown("");
      pickFiles(picker, [imageFile("a")]);
      await expect.poll(attachingShown).toBe(true);
      await userEvent.click(input);
      await leave();
      expect(memos.deleteForever).not.toHaveBeenCalled();
      finish(resized("a"));
      await expect.poll(() => memos.addImages).toHaveBeenCalledOnce();
      expect(memos.deleteForever).not.toHaveBeenCalled();
    });

    it("メモがほかの端末でゴミ箱に入れられていれば、付けられなかったと伝える", async () => {
      const { picker, unmount } = await openPicker();
      memos.trashed = memos.list;
      memos.list = [];
      unmount();
      pickFiles(picker, [imageFile("a")]);
      await expect
        .poll(() => told)
        .toHaveBeenCalledExactlyOnceWith(ID, "「本文」", expect.stringContaining("ゴミ箱"));
      expect(memos.addImages).not.toHaveBeenCalled();
    });
  });
});

it("画像があれば、添付した画像を、このメモの画像として読んで出す(出し方は CardThumbnails のテスト)。大きく見るボタンの名前に、どのメモかを入れる", async () => {
  await shown("本文", { images: [memoImage("i1"), memoImage("i2")] });
  await expect
    .poll(() => page.getByRole("list", { name: "添付した画像" }).getByRole("listitem").all())
    .toHaveLength(2);
  await expect
    .element(page.getByRole("button", { name: "「本文」の画像1を拡大表示" }))
    .toBeInTheDocument();
  await expect.poll(() => loadImage).toHaveBeenCalledWith(ID, "i1", "thumb");
});

it("選んでいないカードの「+N」に、後ろから Shift+Tab で入ったら、並べ直した後の同じ画像のボタンを選び、カードも選んだままにする", async () => {
  await shown("本文", { images: ["i1", "i2", "i3", "i4", "i5"].map((id) => memoImage(id)) });
  // カードの後ろに、Shift+Tab で戻り始める所を置く
  focusStandIn();
  await userEvent.tab({ shift: true });
  await expect.element(page.getByRole("button", { name: /の画像4を拡大表示$/ })).toHaveFocus();
  await expect.element(page.getByRole("button", { name: "画像4を削除" })).toBeInTheDocument();
});

// 取り消し・やり直しの決まり(区切り方・キー等)は、edit-history と EditHistoryButtons のテストで確かめている
describe("取り消し・やり直し", () => {
  const undoButton = page.getByRole("button", { name: "取り消し" });

  it("選んでいる間だけ出す", async () => {
    await shown("本文");
    await expect.element(undoButton).not.toBeInTheDocument();
    await input.click();
    await expect.element(undoButton).toBeVisible();
  });

  it("「画像を添付」の右に置く", async () => {
    await shown("本文");
    await input.click();
    const attach = page
      .getByRole("button", { name: "画像を添付" })
      .element()
      .getBoundingClientRect();
    const undo = undoButton.element().getBoundingClientRect();
    expect(undo.left).toBeCloseTo(attach.right, 0);
    expect(undo.top).toBeCloseTo(attach.top, 0);
  });

  it("取り消したことを、読み上げに伝える", async () => {
    await render(Announcer);
    await shown("本文");
    await input.click();
    await userEvent.keyboard("を足す");
    await expectAnnounced("取り消しました。", () => undoButton.click());
  });

  it("打ってから取り消すと、打つ前の本文に戻して保存する", async () => {
    await shown("本文");
    await input.click();
    await userEvent.keyboard("を足す");
    await undoButton.click();
    await expect.element(input).toHaveValue("本文");
    expect(memos.updateBody).toHaveBeenLastCalledWith(ID, "本文");
  });

  it("カードから離れたら、履歴を消す(戻せるのは、1回の編集の中だけ)", async () => {
    await shown("本文");
    await input.click();
    await userEvent.keyboard("を足す");
    await leave();
    await input.click();
    await expect.element(undoButton).toHaveAttribute("aria-disabled", "true");
  });

  it("ほかの端末やタブで本文が変わったら、履歴を消す(戻すと、その変更を黙って消すため)", async () => {
    const { changeTo } = await shown("本文");
    await input.click();
    await userEvent.keyboard("を足す");
    await changeTo("ほかの端末の本文");
    await expect.element(undoButton).toHaveAttribute("aria-disabled", "true");
  });

  it("変換中にほかの端末やタブから本文が届いたら、まだ出していなくても、履歴を消す(戻すと、届いた本文を黙って消すため)", async () => {
    const { change } = await shown("本文");
    await input.click();
    await userEvent.keyboard("を足す");
    arrived("ほかの端末の本文");
    // 本物の memos も、届いたときにメモを置き換える(本文は手元のまま)
    await change({});
    await expect.element(undoButton).toHaveAttribute("aria-disabled", "true");
  });
});

// 空にしたカードを消す等、離れたときの決まりは、ほかの所へ離れたときと同じ(上の「空にしたとき」等で確かめている)
describe("完了のボタン", () => {
  const doneButton = page.getByRole("button", { name: "完了" });

  // 大きさは、指で触る端末で比べる(マウスが主の端末では、アイコンのボタンはどの大きさの指定でも 32px 四方で、違いが出ないため)
  it("選んでいる間だけ、「やり直し」の右に、同じ大きさで出す", async () => {
    await emulateTouchScreen();
    await shown("本文");
    await expect.element(doneButton).not.toBeInTheDocument();
    await input.click();
    const redo = page.getByRole("button", { name: "やり直し" }).element().getBoundingClientRect();
    const done = doneButton.element().getBoundingClientRect();
    expect(done.left).toBeCloseTo(redo.right, 0);
    expect(done.top).toBeCloseTo(redo.top, 0);
    expect([done.width, done.height]).toEqual([redo.width, redo.height]);
  });

  it("押す間は、本文を選んだままにする(押した瞬間にキーボードが閉じて、ボタンがずれないように)", async () => {
    await shown("本文");
    await input.click();
    const down = new PointerEvent("pointerdown", { bubbles: true, cancelable: true });
    doneButton.element().dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
  });

  it("押したら、このカードの行を選び、カードから離れる(ボタンを隠し、離れたことを伝える)", async () => {
    await shown("本文");
    await input.click();
    await doneButton.click();
    await queuedDone();
    expect(focusCardRow).toHaveBeenCalledExactlyOnceWith(ID);
    expect(memos.blurBody).toHaveBeenCalledWith(ID);
    await expect.element(doneButton).not.toBeInTheDocument();
  });

  it("空にして押したら、完全に削除する", async () => {
    await shown("本文");
    await userEvent.fill(input, "");
    await doneButton.click();
    await queuedDone();
    expect(memos.deleteForever).toHaveBeenCalledExactlyOnceWith(ID);
  });
});

describe("作成・更新の日時", () => {
  // どのタイムゾーンで動かしても、時が1桁と2桁になるように、端末の時刻で作る(幅の違う2つで、そろえ方を確かめるため)
  const CREATED = new Date(2026, 11, 1, 9, 30).getTime();
  const UPDATED = new Date(2026, 11, 17, 14, 5).getTime();
  const times = page.getByText(/^作成/);

  it("選んでいる間だけ出し、離れたら隠す(いつも出すと、1行のメモも2行分の高さになるため)", async () => {
    await shown("メモ", { createdAt: CREATED, updatedAt: UPDATED });
    await expect.element(times).not.toBeInTheDocument();
    await input.click();
    await expect
      .element(times)
      .toHaveTextContent(`作成 ${formatMemoTime(CREATED)} · 更新 ${formatMemoTime(UPDATED)}`);
    await leave();
    await expect.element(times).not.toBeInTheDocument();
  });

  // 選んだカードの、下の列の位置。日時の右の端は、文字で測る(縦に並ぶときは、長い方の行)
  async function bottomRow(width: string) {
    await shown("メモ", { createdAt: CREATED, updatedAt: UPDATED });
    const article = document.querySelector("article")!;
    article.style.width = width;
    await input.click();
    await expect.element(times).toBeVisible();
    const card = article.getBoundingClientRect();
    const attach = page.getByRole("button", { name: "画像を添付" }).element();
    const button = attach.getBoundingClientRect();
    const dates = times.element().getBoundingClientRect();
    const [created, updated] = [...times.element().querySelectorAll("time")].map((time) =>
      time.getBoundingClientRect(),
    );
    return {
      card,
      button,
      dates,
      created,
      updated,
      left: button.left - card.left,
      right: card.right - Math.max(created.right, updated.right),
      // 右上の「×」の線の端まで(ボタンの中の、線の周りの空きも含む)
      crossRight:
        card.right - deleteButton.element().querySelector("path")!.getBoundingClientRect().right,
    };
  }

  // カードの幅は、サイドバーを出した幅 768px の画面と、幅 360px のスマホでの幅。どちらでも、日時はボタンの横に収まる
  it.each([
    ["PC", NARROWEST_WIDE, "496px", false],
    ["タブレット(ボタンが大きい)", NARROWEST_WIDE, "496px", true],
    ["PC の狭い窓", DEFAULT_SIZE, "336px", false],
    ["スマホ(ボタンが大きい)", DEFAULT_SIZE, "336px", true],
  ])(
    "%s: 画像を付けるボタンの左と下の余白を、カードの内側の余白にそろえ、日時はボタンと縦の真ん中でそろえる",
    async (_, size, width, touch) => {
      if (touch) await emulateTouchScreen();
      await setViewport(size);
      const { card, button, dates, left } = await bottomRow(width);
      // 枠の線(1px)と内側の余白の分だけ内側
      const inset = 1 + spacing("card");
      expect(left).toBeCloseTo(inset, 0);
      expect(card.bottom - button.bottom).toBeCloseTo(inset, 0);
      expect(dates.top + dates.bottom).toBeCloseTo(button.top + button.bottom, 0);
    },
  );

  it("広い画面では、日時の右の余白を、カードの内側の余白にそろえる", async () => {
    await setViewport(NARROWEST_WIDE);
    const { right } = await bottomRow("496px");
    expect(right).toBeCloseTo(1 + spacing("card"), 0);
  });

  it.each([
    ["スマホ(「×」のボタンが大きい)", true],
    ["PC の狭い窓", false],
  ])(
    "%s: 狭い画面では、日時の右の端を、右上の「×」の線の端にそろえる(日時だけが枠に寄って見えないように)",
    async (_, touch) => {
      if (touch) await emulateTouchScreen();
      const { crossRight, right } = await bottomRow("336px");
      expect(right).toBeCloseTo(crossRight, 0);
    },
  );

  it("縦に並べたときは、作成と更新の左の端をそろえる(時の桁数が違っても、日付がそろうように)", async () => {
    const { created, updated } = await bottomRow("336px");
    expect(updated.left).toBeCloseTo(created.left, 0);
  });

  it("狭くてボタンと並ばないときは、次の行の右に回す", async () => {
    await emulateTouchScreen();
    const { button, dates, crossRight, right } = await bottomRow("200px");
    expect(dates.top).toBeGreaterThanOrEqual(button.bottom);
    expect(right).toBeCloseTo(crossRight, 0);
  });

  // カードの幅は、幅 320px・360px のスマホでの幅
  it.each([
    ["296px", 16],
    ["336px", 16],
    ["296px", 24],
    ["336px", 24],
  ])(
    "スマホ(カードの幅 %s、文字の大きさ %ipx)で、日時は「完了」のボタンに重ならず、カードからもはみ出さない(「完了」を押せるように)",
    async (width, fontSize) => {
      const root = document.documentElement;
      root.style.fontSize = `${fontSize}px`;
      onTestFinished(() => {
        root.style.removeProperty("font-size");
      });
      await emulateTouchScreen();
      const { card, dates, right } = await bottomRow(width);
      const done = page.getByRole("button", { name: "完了" });
      expect(overlaps(dates, done.element().getBoundingClientRect())).toBe(false);
      expect(pressArea(done.element())).toMatchObject({ width: touchSize(), height: touchSize() });
      expect(dates.left).toBeGreaterThan(card.left);
      expect(right).toBeGreaterThan(0);
    },
  );

  // カードの幅は、幅 320px・360px のスマホでの幅(文字が2倍なら、画面の余白も2倍の 24px ずつ)
  it.each(["272px", "312px"])(
    "文字を2倍にしたスマホ(カードの幅 %s)でも、「完了」までのボタンは、カードの中に収まる",
    async (width) => {
      await emulateTouchScreen();
      await setBrowserTextSize(32);
      const { card } = await bottomRow(width);
      for (const name of ["画像を添付", "取り消し", "やり直し", "完了"]) {
        const button = page.getByRole("button", { name }).element().getBoundingClientRect();
        expect(button.right, name).toBeLessThan(card.right);
      }
    },
  );

  it.each([
    ["狭い画面(767px まで)では、ボタンと日時の間を空けず", WIDEST_NARROW, 0],
    ["広い画面(768px から)では、ボタンと日時の間を 8px 空け", NARROWEST_WIDE, 8],
  ] as const)("%s、入る幅があれば1行に並べる", async (_, size, gap) => {
    await setViewport(size);
    const { card, button, right } = await bottomRow("480px");
    const article = document.querySelector("article")!;
    // 画像を付けるボタンと同じ行の、一番右のボタンの右の端
    const buttonsRight = Math.max(
      ...[...article.querySelectorAll("button")]
        .map((element) => element.getBoundingClientRect())
        .filter(({ top }) => top === button.top)
        .map((box) => box.right),
    );
    const text = document.createRange();
    text.selectNodeContents(times.element());
    // 1行に並ぶ、最も狭い幅
    const fits = buttonsRight - card.left + gap + text.getBoundingClientRect().width + right;
    const datesTop = () => times.element().getBoundingClientRect().top;
    const buttonBottom = () =>
      page.getByRole("button", { name: "画像を添付" }).element().getBoundingClientRect().bottom;
    article.style.width = `${fits + 1}px`;
    expect(datesTop()).toBeLessThan(buttonBottom());
    article.style.width = `${fits - 1}px`;
    expect(datesTop()).toBeGreaterThanOrEqual(buttonBottom());
  });
});

describe("指で触る端末(スマホ)での、ボタンの大きさと場所", () => {
  beforeEach(emulateTouchScreen);

  const square = () => ({ width: touchSize(), height: touchSize() });
  const removeImageButton = (image: string) => page.getByRole("button", { name: `${image}を削除` });

  it("「×」は、指で押す大きさにし、本文の欄にも、すぐ下の画像の「×」にも掛からない(本文の右の端を押して、削除しないように。1行のメモでも)", async () => {
    await shown("本文", { images: ["i1", "i2", "i3", "i4"].map((id) => memoImage(id)) });
    await input.click();
    await expect.element(removeImageButton("画像4")).toBeVisible();
    const area = pressArea(deleteButton.element());
    expect(area).toMatchObject(square());
    expect(overlaps(area, textarea().getBoundingClientRect())).toBe(false);
    expect(overlaps(area, pressArea(removeImageButton("画像4").element()))).toBe(false);
  });

  it.each([
    ["画像と、その「×」", [memoImage("i1")], [/の画像1を拡大表示$/, "画像1を削除"]],
    ["ボタンの列", [], ["画像を添付"]],
  ])(
    "折りたたむボタンは、指で押す大きさにし、上の本文の欄にも、下の%sにも掛からない",
    async (_, images, below) => {
      await shown(ELEVEN_LINES, { images });
      await input.click();
      const fold = page.getByRole("button", { name: /を折りたたむ$/ });
      await expect.element(fold).toBeVisible();
      const area = pressArea(fold.element());
      expect(area).toMatchObject(square());
      expect(overlaps(area, textarea().getBoundingClientRect())).toBe(false);
      for (const name of below) {
        const neighbor = pressArea(page.getByRole("button", { name }).element());
        expect(overlaps(area, neighbor)).toBe(false);
      }
    },
  );

  it.each([
    ["スマホ", DEFAULT_SIZE],
    ["タブレット", NARROWEST_WIDE],
  ])(
    "%s: 「×」は、カードの内側の余白の分だけ、枠から離す(押している間の背景が、枠に寄って見えないように。画像を付けるボタンと同じ)",
    async (_, size) => {
      await setViewport(size);
      await shown("本文");
      const card = page.getByRole("article").element().getBoundingClientRect();
      const button = deleteButton.element().getBoundingClientRect();
      const inset = 1 + spacing("card");
      expect(card.right - button.right).toBeCloseTo(inset, 0);
      expect(button.top - card.top).toBeCloseTo(inset, 0);
    },
  );

  describe("「リンクを開く」を、本文の最後から2行目の URL の下に出したとき", () => {
    const LINK = "https://example.com";
    const openLink = page.getByRole("link", { name: /^リンクを開く/ });

    // before の後の行に URL、その次に最後の行を置いたカードを出し、カーソルを URL の上に置く
    async function shownWithLink(before: string, images: Memo["images"] = []) {
      await shown(`${before}\n${LINK}\n最後の行`, { images });
      // 吹き出しは文字の下端に付くため、文字の低いフォントの PC では、広がりが下のボタンに届かない。
      // どのフォントでも届くよう、行の高さ(24px)は変えずに、字を大きくする
      Object.assign(textarea().style, { fontSize: "20px", lineHeight: "24px" });
      await input.click();
      const at = before.length + 5;
      textarea().setSelectionRange(at, at);
      await expect.element(openLink).toBeVisible();
    }

    it("すぐ下の画像の「×」の押せる所は、狭くならない(重なる所は「×」が受ける)", async () => {
      await shownWithLink("1行目", [memoImage("i1")]);
      const remove = removeImageButton("画像1").element();
      const { width, height } = pressArea(remove);
      textarea().setSelectionRange(0, 0);
      await expect.element(openLink).not.toBeInTheDocument();
      expect(pressArea(remove)).toMatchObject({ width, height });
    });

    it("折りたたむボタンの押せる所も、狭くならない(隣を押し間違えないように)", async () => {
      await shownWithLink(lines(10));
      const fold = page.getByRole("button", { name: /を折りたたむ$/ }).element();
      expect(pressArea(fold)).toMatchObject(square());
    });
  });
});

describe("削除のボタン", () => {
  it("読み上げの名前に、どのメモかを入れ(本文の最初の行。名前の付け方は memo-name のテスト)、吹き出しは「削除」だけ", async () => {
    await shown("買い物\n牛乳");
    const named = page.getByRole("button", { name: "「買い物」を削除" });
    await expect.element(named).toBeInTheDocument();
    expect(await tooltipText(named)).toBe("削除");
  });

  it("画像だけのメモは、読み上げの名前でも空とは呼ばない(要らないメモだと思って消さないように)", async () => {
    await shown("", { images: [memoImage("i1")] });
    await expect
      .element(page.getByRole("button", { name: "画像だけのメモを削除", exact: true }))
      .toBeInTheDocument();
  });

  it("押したら、ゴミ箱に入れる", async () => {
    await shown("本文");
    await userEvent.click(deleteButton);
    expect(memos.moveToTrash).toHaveBeenCalledExactlyOnceWith(ID);
  });

  it("ゴミ箱に入れる前に、このカードの本文を渡して、隣を覚えておく(ボタンがカードごと消えた後に選ぶため)", async () => {
    await shown("本文");
    await userEvent.click(deleteButton);
    expect(rememberNeighbor).toHaveBeenCalledExactlyOnceWith(input.element());
    expect(vi.mocked(rememberNeighbor).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(memos.moveToTrash).mock.invocationCallOrder[0],
    );
  });

  it("カードに、メモの ID を付ける(戻したカードを探すため)", async () => {
    await shown("本文");
    expect(input.element().closest("article")).toHaveAttribute("data-memo-id", ID);
  });
});

describe("送れるのを待っている印", () => {
  // 印の中身(読み上げの名前等)は、WaitingMark のテストで確かめている
  const mark = page.getByRole("img", { name: "未送信" });

  // このテストのメモ(ID)だけ、送れるのを待っていることにする。
  // 次のテストに持ち越さないよう、テストの終わりに初めの答え(待っていない)に戻す
  function waitingForThisMemo() {
    vi.mocked(syncStatus.isWaiting).mockImplementation((id) => id === ID);
    onTestFinished(() => {
      vi.mocked(syncStatus.isWaiting).mockReset();
    });
  }

  it("送れるのを待っているメモに付ける(どれが届いていないか分かるように)", async () => {
    waitingForThisMemo();
    await shown("本文");
    await expect.element(mark).toBeVisible();
  });

  it("付けても、本文の幅もカードの高さも変えない(印は勝手に出入りするため、押そうとした所がずれないように)", async () => {
    waitingForThisMemo();
    // 待っているカードと、待っていないカードを並べて比べる
    await shown("本文");
    await render(MemoCard, { memo: makeMemo("other", "本文") });
    await expect.element(mark).toBeVisible();
    const [waiting, other] = page.getByRole("article").elements();
    const size = (card: Element) => ({
      text: card.querySelector("textarea")!.getBoundingClientRect().width,
      card: card.getBoundingClientRect().height,
    });
    expect(size(waiting)).toEqual(size(other));
  });

  it("選んで画像を4枚付けていても、本文・「×」の絵・画像・下の行(画像を添付・日時)のどれにも重ならない(1行のメモでも)", async () => {
    waitingForThisMemo();
    await shown("本文", { images: ["i1", "i2", "i3", "i4"].map((id) => memoImage(id)) });
    await input.click();
    await expect.element(page.getByText(/^作成/)).toBeVisible();
    // 丸い札(印の外側)の大きさで比べる
    const badge = mark.element().parentElement!.getBoundingClientRect();
    for (const element of [
      textarea(),
      deleteButton.element().querySelector("svg")!,
      page.getByRole("button", { name: "画像4を削除" }).element(),
      page.getByRole("button", { name: /の画像4を拡大表示$/ }).element(),
      page.getByRole("button", { name: "画像を添付" }).element(),
      page.getByText(/^作成/).element(),
    ])
      expect(overlaps(badge, element.getBoundingClientRect())).toBe(false);
  });

  it.for([
    ["狭い画面(767px まで)", WIDEST_NARROW, false],
    ["広い画面(768px から)", NARROWEST_WIDE, false],
    ["指で触る広い画面(タブレット。「×」のボタンが大きい)", NARROWEST_WIDE, true],
  ] as const)("%s: 「×」の、印に近い端を押しても「×」が受ける", async ([, size, touch]) => {
    if (touch) await emulateTouchScreen();
    await setViewport(size);
    waitingForThisMemo();
    await shown("本文");
    await expect.element(mark).toBeVisible();
    const { right } = deleteButton.element().getBoundingClientRect();
    const icon = mark.element().getBoundingClientRect();
    const hit = document.elementFromPoint(right - 1, (icon.top + icon.bottom) / 2);
    expect(hit?.closest("button")).toBe(deleteButton.element());
  });

  it("待っていないメモには付けない", async () => {
    await shown("本文");
    await expect.element(mark).not.toBeInTheDocument();
  });
});

// 知らせの文と、いつ出すかの細かい所は、TooLongAlert のテストで確かめている
it("長すぎるなら、保存されていないことも知らせ、本文の入力欄に誤りの印と、知らせの説明を付ける(このメモの本文を渡している)", async () => {
  const body = "あ".repeat(MAX_BODY_LENGTH + 1);
  await shown(body);
  await expect.element(page.getByText("メモが長すぎるため、保存されていません")).toBeVisible();
  await expect.element(input).toHaveAttribute("aria-invalid", "true");
  await expect
    .element(input)
    .toHaveAccessibleDescription(
      `メモが長すぎるため、保存されていません （${spokenLengthLabel(body, MAX_BODY_LENGTH)}）。`,
    );
});

it("長すぎなければ、本文の入力欄に誤りの印を付けない", async () => {
  await shown("本文");
  await expect.element(input).toHaveAttribute("aria-invalid", "false");
  await expect.element(input).not.toHaveAttribute("aria-describedby");
});

describe("折りたたみ", () => {
  // たたむ・出す・カードの頭まで戻す等の細かい所は、CardBody のテストで確かめている
  it("長い本文はたたみ、本文を選んだら全文を出す(書ける欄として渡している)", async () => {
    await shown(ELEVEN_LINES);
    // どのメモかも渡している
    await expect
      .element(page.getByRole("button", { name: "「1行目」を全て表示" }))
      .toBeInTheDocument();
    await userEvent.click(input);
    await expect.element(page.getByRole("button", { name: /を折りたたむ$/ })).toBeInTheDocument();
  });

  it("「折りたたむ」で、画面の外に出たカードの頭まで戻す(戻す先として、カードを渡している)", async () => {
    await shown(ELEVEN_LINES);
    const card = page.getByRole("article").element();
    // 画面を下に送れるよう、カードの後ろに余白を足す。前にも余白を足し、カードの頭が画面の頭と別の所になるようにする
    const spacer = document.body.appendChild(document.createElement("div"));
    spacer.style.height = "3000px";
    const before = document.createElement("div");
    before.style.height = "500px";
    card.before(before);
    onTestFinished(() => {
      spacer.remove();
      before.remove();
    });
    await userEvent.click(page.getByRole("button", { name: /を全て表示$/ }));
    scrollBy(0, card.getBoundingClientRect().top + 100);
    (page.getByRole("button", { name: /を折りたたむ$/ }).element() as HTMLElement).click();
    await expect.poll(() => card.getBoundingClientRect().top).toBe(0);
  });
});

describe("「リンクを開く」の吹き出し", () => {
  // 吹き出しそのものの扱いは、OpenLinkBubble のテストで確かめている
  const LINK = "https://example.com";
  const WITH_LINK = `見て ${LINK} です`;
  // URL の中のどこか
  const IN_URL = 10;
  const bubble = page.getByRole("link", { name: `リンクを開く（新しいタブ）: ${LINK}` });

  // 入力欄を選び、カーソルを at に置く
  async function cursorAt(at: number) {
    await userEvent.click(input);
    textarea().setSelectionRange(at, at);
  }

  it("カーソルが URL の上にあれば出し、外れたら消す", async () => {
    await shown(WITH_LINK);
    await cursorAt(IN_URL);
    await expect.element(bubble).toBeVisible();
    textarea().setSelectionRange(0, 0);
    await expect.element(bubble).not.toBeInTheDocument();
  });

  it("ハイコントラストの表示でも、本文の URL の下線より手前に出す(下線は、そこでは入力欄より手前に描くため)", async () => {
    await emulateMedia([{ name: "forced-colors", value: "active" }]);
    await shown(`${WITH_LINK}\n次の行`);
    await cursorAt(IN_URL);
    await expect.element(bubble).toBeVisible();
    // 下線の層は押しても素通りするため、どちらが手前かを測る間だけ、押せるようにする
    const underlines = input.element().parentElement!.querySelector<HTMLElement>("[aria-hidden]")!;
    underlines.style.pointerEvents = "auto";
    const box = bubble.element().getBoundingClientRect();
    const x = (box.left + box.right) / 2;
    // 層は入力欄の中だけにあるため、吹き出しの、入力欄に重なる上の端の近くで見る
    expect(document.elementFromPoint(x, box.top + 3)).toBe(bubble.element());
  });

  it("出している間だけ、入力欄の説明に案内を足す(長すぎるときの知らせの説明は残す)", async () => {
    const body = `${WITH_LINK}${"あ".repeat(MAX_BODY_LENGTH)}`;
    await shown(body);
    const tooLong = `メモが長すぎるため、保存されていません （${spokenLengthLabel(body, MAX_BODY_LENGTH)}）。`;
    await expect.element(input).toHaveAccessibleDescription(tooLong);
    await cursorAt(IN_URL);
    await expect.element(bubble).toBeVisible();
    await expect
      .element(input)
      .toHaveAccessibleDescription(`${tooLong} Tab で「リンクを開く」に移れます`);
    textarea().setSelectionRange(0, 0);
    await expect.element(bubble).not.toBeInTheDocument();
    await expect.element(input).toHaveAccessibleDescription(tooLong);
  });

  it("Tab で入力欄から吹き出しへ移っても消えず、Shift+Tab で入力欄へ戻っても消えない", async () => {
    await shown(WITH_LINK);
    await cursorAt(IN_URL);
    await userEvent.tab();
    await expect.element(bubble).toHaveFocus();
    await userEvent.tab({ shift: true });
    await expect.element(input).toHaveFocus();
    await expect.element(bubble).toBeVisible();
  });

  it("カーソルを URL の上に置いたまま、ほかへ移ってから入力欄に戻ったら、また出す(カーソルは動いていないため、選んだときに確かめる)", async () => {
    await shown(WITH_LINK);
    await cursorAt(IN_URL);
    // 吹き出し、削除のボタンへと移る。吹き出しから離れたので、吹き出しは消える
    await userEvent.tab();
    await userEvent.tab();
    await expect.element(deleteButton).toHaveFocus();
    await expect.element(bubble).not.toBeInTheDocument();
    // 吹き出しがないため、1つ戻ると入力欄
    await userEvent.tab({ shift: true });
    await expect.element(input).toHaveFocus();
    await expect.element(bubble).toBeVisible();
  });

  // Esc が、ほかの Esc の扱い(狭い画面のサイドバーを閉じる)に、済んだと伝えたか
  function escapeHandled(): () => boolean {
    let handled = false;
    const listen = (e: KeyboardEvent) => {
      if (e.key === "Escape") handled = e.defaultPrevented;
    };
    window.addEventListener("keydown", listen);
    onTestFinished(() => window.removeEventListener("keydown", listen));
    return () => handled;
  }

  it("入力欄で Esc を押すと、吹き出しだけを閉じ、選択もカーソルも動かさない。カーソルを動かすと、また出す", async () => {
    const handled = escapeHandled();
    await shown(WITH_LINK);
    await cursorAt(IN_URL);
    await expect.element(bubble).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(bubble).not.toBeInTheDocument();
    await expect.element(input).toHaveFocus();
    expect(textarea().selectionStart).toBe(IN_URL);
    expect(handled()).toBe(true);
    await userEvent.keyboard("{ArrowRight}");
    await expect.element(bubble).toBeVisible();
  });

  it("変換中(IME)の Esc では閉じない(変換を取り消すための Esc のため)", async () => {
    await shown(WITH_LINK);
    await cursorAt(IN_URL);
    await expect.element(bubble).toBeVisible();
    textarea().dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", isComposing: true, bubbles: true }),
    );
    await quietPeriod();
    await expect.element(bubble).toBeVisible();
  });

  it("吹き出しがなければ、Esc はほかの扱いに任せる", async () => {
    const handled = escapeHandled();
    await shown(WITH_LINK);
    await cursorAt(0);
    await userEvent.keyboard("{Escape}");
    await expect.element(input).toHaveFocus();
    expect(handled()).toBe(false);
  });

  it("閉じた後、カードから離れて戻ったら、また出す", async () => {
    await shown(WITH_LINK);
    await cursorAt(IN_URL);
    await userEvent.keyboard("{Escape}");
    await expect.element(bubble).not.toBeInTheDocument();
    await userEvent.tab();
    await expect.element(deleteButton).toHaveFocus();
    await userEvent.tab({ shift: true });
    await expect.element(input).toHaveFocus();
    await expect.element(bubble).toBeVisible();
  });

  it("入力欄から、ほかの所へ移ったら消す", async () => {
    await shown(WITH_LINK);
    await cursorAt(IN_URL);
    await userEvent.click(deleteButton);
    await expect.element(bubble).not.toBeInTheDocument();
  });
});
