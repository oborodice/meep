import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { silenceErrors } from "#shared/test/console";
import { render } from "vitest-browser-svelte";
import { hasSelectedFrame, lineColor } from "../../test/color";
import { MAX_BODY_LENGTH } from "#shared/memo";
import { spokenLengthLabel } from "../ui/length-label";
import { pressKeyWhileComposing } from "../../test/ime";
import { paste } from "../../test/paste";
import { drag, dropFiles, dropOutlined } from "../../test/drop";
import { resizeImage, type ResizedImage } from "../images/resize";
import { imageFile, nameOf, png, resizeByName, resized } from "../../test/images";
import { nextFrame } from "../../test/frame";
import { gate } from "../../test/gate";
import { quietPeriod, REAL_RESIZE_WAIT } from "../../test/wait";
import { overlaps } from "../../test/overlaps";
import { spinner } from "../../test/placement";
import { spacing } from "../../test/spacing";
import MemoForm from "./MemoForm.svelte";
import { viewer } from "../images/viewer/viewer.svelte";
import { memos } from "./memos.svelte";
import { hasFinePointer } from "../focus/pointer";
import { focusStandIn } from "../../test/stand-in";
import Announcer from "../ui/Announcer.svelte";
import NotAttached from "../images/attach/NotAttached.svelte";
import { expectAnnounced } from "../../test/announced";
import { leaveDeletedCategory, takeFormFocus } from "../categories/deleted-elsewhere";
import { category } from "#shared/test/categories";
import { fakeCategories, resetCategories } from "../../test/fake-categories.svelte";
import { fakeDrafts, resetDrafts } from "../../test/fake-drafts.svelte";
import { Draft } from "./draft.svelte";
import { memo } from "#shared/test/memo";
import { setBrowserTextSize } from "../../test/text-size";
import { emulateTouchScreen, touchSize } from "../../test/touch";
import { focusedOutsideInput } from "../../test/outside-input";
import { centerOf } from "../../test/point";
import { holdMouseDown } from "../../test/chromium";
import { DOUBLE_PRESS_MS } from "../stray-press";
import { pressAt } from "../../test/press-at";

// マウスが主の端末(PC)か。開いたとき・追加したときに入力欄を選ぶかが変わる(見分け方は pointer のテストで確かめている)
vi.mock("../focus/pointer", () => ({ hasFinePointer: vi.fn(() => true) }));

// 書いたメモの行き先。端末の保存・送信は、src/lib/memos/memos.integration.test.ts で確かめている
vi.mock("./memos.svelte", () => ({ memos: { add: vi.fn() } }));
// 書きかけの置き場所。画面を移る・読み込み直すと戻ることは、src/lib/memos/drafts.integration.test.ts で確かめている
vi.mock("./drafts.svelte", async () => ({
  drafts: (await import("../../test/fake-drafts.svelte")).fakeDrafts,
}));
vi.mock("../categories/categories.svelte", async () => ({
  categories: (await import("../../test/fake-categories.svelte")).fakeCategories,
}));
// 画像を付ける決まり(上限・付けられないとき・URL の片付け等)は、Attachments のテストで確かめている。ここでは書く欄とのつなぎを確かめる。
// 画像を縮める処理を見張る。ふだんは本物のまま動き、縮め終わるのを待たせる・すぐ返すときだけ差し替える
vi.mock("../images/resize", { spy: true });

// 差し替えは、テストの終わりに本物に戻す(設定の restoreMocks は、vi.mock の見張りの差し替えを戻さないため)
afterEach(() => {
  vi.mocked(resizeImage).mockReset();
});

const input = page.getByRole("textbox", { name: "メモを入力" });
const addButton = page.getByRole("button", { name: "追加" });
const fileInput = page.getByLabelText("添付する画像のファイル");
const attachButton = page.getByRole("button", { name: "画像を添付" });
const thumbnails = page.getByRole("list", { name: "添付する画像" }).getByRole("img");
// 追加したことの読み上げ(Announcer.svelte。縮めていることの読み上げの囲みも、いつも置いてあるため、文で見分ける)
const added = page.getByRole("status").getByText("追加しました。");
// 追加しなかったときに、読み上げで伝えていないか。前のテストの知らせが残っていることがあるため、
// 入れ直していない(消えたか、前のまま)かで見る
function expectNotAnnounced(before: Element | null) {
  const now = added.query();
  expect(now === null || now === before).toBe(true);
}
// 付けられなかった画像の知らせ(長すぎるときの知らせの囲みも、いつも置いてあるため、中の並びで見分ける)
const imageErrors = page.getByRole("alert").filter({ has: page.getByRole("list") });

// 縮める処理を、ファイルの名前の縮めた画像をすぐ返すものに差し替える(本物の縮める時間を待たずに済むように)
function resizeQuickly() {
  vi.mocked(resizeImage).mockImplementation(resizeByName);
}

// 付けた画像として memos.add に渡したものの名前(中身の頭)
async function addedNames(): Promise<string[]> {
  const [, , images] = vi.mocked(memos.add).mock.lastCall!;
  return Promise.all(images!.map(nameOf));
}

// 本文だけのメモを、このカテゴリに1度だけ追加したか
function expectAdded(body: string, categoryId: string | null) {
  expect(memos.add).toHaveBeenCalledExactlyOnceWith(body, categoryId, [], {
    onUnsaved: expect.any(Function),
    id: expect.any(String),
  });
}

function textarea(): HTMLTextAreaElement {
  return input.element() as HTMLTextAreaElement;
}

// modifier(Control・Meta)を押したまま、Enter を押す
function pressEnterWith(modifier: string) {
  return userEvent.keyboard(`{${modifier}>}{Enter}{/${modifier}}`);
}

beforeEach(() => {
  resetDrafts();
  resetCategories();
  vi.mocked(hasFinePointer).mockReturnValue(true);
});

it("入力欄の下の列の、左に画像を付けるボタン、右の端に追加を置く(どちらも枠の中)", async () => {
  await render(MemoForm);
  const form = input.element().closest("form")!.getBoundingClientRect();
  const field = input.element().getBoundingClientRect();
  const attach = attachButton.element().getBoundingClientRect();
  const add = addButton.element().getBoundingClientRect();
  // 同じ列で、入力欄より下
  expect(attach.top).toBeGreaterThanOrEqual(field.bottom);
  expect(Math.abs(attach.top + attach.height / 2 - (add.top + add.height / 2))).toBeLessThan(1);
  // 左・右・下の端(枠の線 1px と、内側の余白の分だけ内側)
  const inset = 1 + spacing("card");
  expect(attach.left - form.left).toBeCloseTo(inset, 0);
  expect(form.right - add.right).toBeCloseTo(inset, 0);
  expect(form.bottom - add.bottom).toBeCloseTo(inset, 0);
});

it("内側の余白は、メモのカードと同じ(本文の書き出し・下の列の位置が、書く欄とカードでそろうように)", async () => {
  await render(MemoForm);
  const style = getComputedStyle(input.element().closest("form")!);
  expect([style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft]).toEqual(
    Array(4).fill(`${spacing("card")}px`),
  );
});

it("枠の線は、いつもの線。入力欄を選ぶと、カードと同じく、選んでいる所の枠にする(入力欄の枠線を消したため、書いているところだと分かるように)", async () => {
  await render(MemoForm);
  const form = input.element().closest("form")!;
  input.element().blur();
  expect(getComputedStyle(form).borderTopColor).toBe(lineColor());
  expect(hasSelectedFrame(form)).toBe(false);
  (input.element() as HTMLTextAreaElement).focus();
  await expect.poll(() => hasSelectedFrame(form)).toBe(true);
});

// 線の引き方(位置・色・折り返し・送り・打った文字に合わせる等)は、LinkUnderlines のテストで確かめている
it("打った URL に、カードと同じく下線を引き、追加して空にしたら線も消す", async () => {
  await render(MemoForm);
  await userEvent.type(input, "見て https://example.com");
  const line = page.getByText("https://example.com", { exact: true });
  await expect.poll(() => getComputedStyle(line.element()).textDecorationLine).toBe("underline");
  await userEvent.click(addButton);
  await expect.element(line).not.toBeInTheDocument();
});

// 追加すると(memos.add)、ID が id のメモを返し、then を呼ぶ
function addReturns(id: string, then = () => {}) {
  vi.mocked(memos.add).mockImplementation((body) => {
    then();
    return memo(id, body);
  });
  onTestFinished(() => {
    vi.mocked(memos.add).mockReset();
  });
}

// 追加すると、本物の一覧と同じく、そのメモのカードを包む行をページの一覧に足す。返すのは、その行
// (行の形は IncrementalList.svelte と同じ。本物の一覧とのつなぎは、App のテストで確かめている)
function addShowsRow(id: string): HTMLElement {
  const list = document.body.appendChild(document.createElement("ul"));
  onTestFinished(() => list.remove());
  const row = document.createElement("li");
  row.tabIndex = -1;
  row.innerHTML = `<article data-memo-id="${id}"></article>`;
  addReturns(id, () => list.append(row));
  return row;
}

describe("追加する", () => {
  it("「追加」を押すと追加し、入力欄を空にして、PC では入力欄に戻す(続けて書けるように)", async () => {
    await render(MemoForm);
    await userEvent.fill(input, "本文");
    await userEvent.click(addButton);
    expectAdded("本文", null);
    await expect.element(input).toHaveValue("");
    await expect.element(input).toHaveFocus();
  });

  it("PC で「追加」を、少し間を置いてもう一度押しても、1度だけ追加し、入力欄を選んだまま(続けて打った文字が、次のメモに入るように)", async () => {
    await render(MemoForm);
    await userEvent.fill(input, "本文");
    await pressAt(centerOf(addButton.element()), [0, 2 * DOUBLE_PRESS_MS]);
    // キーで打つ(かな・漢字は、テストのブラウザでは、選択が外れていても前のカーソルの所に入る)
    await userEvent.keyboard("next");
    expectAdded("本文", null);
    await expect.element(input).toHaveValue("next");
  });

  it("PC で、ほかの入力欄を選んでいるときに、押せない「追加」を押したら、そこから離れる(カード・カテゴリの名前は、離れて終えるため)", async () => {
    await render(MemoForm);
    const other = focusedOutsideInput("textarea");
    await pressAt(centerOf(addButton.element()), [0]);
    expect(document.activeElement).not.toBe(other);
  });

  it("PC で、押せる「追加」を押したら、追加する前に入力欄から離れる(変換中なら、欄を空にする前に、ブラウザが変換を終えるように)", async () => {
    await render(MemoForm);
    await userEvent.fill(input, "本文");
    await holdMouseDown(addButton.element());
    await expect.element(input).not.toHaveFocus();
    expect(memos.add).not.toHaveBeenCalled();
  });

  it("スマホで、押せない「追加」に触れたら、入力欄から離れる(キーボードを閉じられるように)", async () => {
    vi.mocked(hasFinePointer).mockReturnValue(false);
    await emulateTouchScreen();
    await render(MemoForm);
    textarea().focus();
    await pressAt(centerOf(addButton.element()), [0], { touch: true });
    await expect.element(input).not.toHaveFocus();
  });

  it("スマホでは、入力欄を空にして、追加したカードの行を選ぶ(入力欄から離れて、キーボードを閉じるため)。追加したことは読み上げる", async () => {
    vi.mocked(hasFinePointer).mockReturnValue(false);
    const row = addShowsRow("new");
    await render(MemoForm);
    await render(Announcer);
    await userEvent.fill(input, "本文");
    await expectAnnounced("追加しました。", () => userEvent.click(addButton));
    await expect.element(input).toHaveValue("");
    expect(document.activeElement).toBe(row);
  });

  it("スマホで、追加したカードの行が画面になければ、見出しを選ぶ(入力欄にも、ページの頭にも戻さない)", async () => {
    vi.mocked(hasFinePointer).mockReturnValue(false);
    addReturns("new");
    const heading = document.body.appendChild(document.createElement("h1"));
    heading.tabIndex = -1;
    onTestFinished(() => heading.remove());
    await render(MemoForm);
    await userEvent.fill(input, "本文");
    await userEvent.click(addButton);
    await expect.element(input).toHaveValue("");
    expect(document.activeElement).toBe(heading);
  });

  it("カテゴリを渡すと、そのカテゴリに入れて追加する", async () => {
    await render(MemoForm, { categoryId: "c1" });
    await userEvent.fill(input, "本文");
    await userEvent.click(addButton);
    expectAdded("本文", "c1");
  });

  // 読み上げの囲み(見せない・入れ直す・消すまでの時間)は、Announcer のテストで確かめている
  it("追加したら、読み上げに伝える(欄が空になり選択も残るため、読み上げでは追加できたか分からない)。続けて追加しても、また伝える", async () => {
    await render(MemoForm);
    await render(Announcer);
    await expectAnnounced("追加しました。", async () => {
      await userEvent.fill(input, "1つ目");
      await pressEnterWith("Control");
    });
    await expectAnnounced("追加しました。", async () => {
      await userEvent.fill(input, "2つ目");
      await userEvent.click(addButton);
    });
  });

  it("カテゴリの画面で追加しても、同じく伝える", async () => {
    await render(MemoForm, { categoryId: "c1" });
    await render(Announcer);
    await expectAnnounced("追加しました。", async () => {
      await userEvent.fill(input, "本文");
      await userEvent.click(addButton);
    });
  });

  it("Ctrl+Enter・Cmd+Enter で追加できることを、読み上げに伝える", async () => {
    await render(MemoForm);
    await expect.element(input).toHaveAttribute("aria-keyshortcuts", "Control+Enter Meta+Enter");
  });

  it.each(["Control", "Meta"])("%s+Enter で追加する(Mac は Cmd+Enter)", async (modifier) => {
    await render(MemoForm);
    await userEvent.fill(input, "本文");
    await pressEnterWith(modifier);
    expectAdded("本文", null);
  });

  it("Enter だけなら、改行し、追加しない", async () => {
    await render(MemoForm);
    await userEvent.fill(input, "一行目");
    await userEvent.keyboard("{Enter}");
    expect(memos.add).not.toHaveBeenCalled();
    await expect.element(input).toHaveValue("一行目\n");
  });

  it("変換中の Ctrl+Enter では、追加しない(変換を確定するつもりのキーで、追加してしまわないように)", async () => {
    await render(MemoForm);
    await userEvent.fill(input, "本文");
    // 本物の変換(IME)を起こし、変換中のまま Ctrl+Enter を押す(2 は Ctrl)
    await pressKeyWhileComposing("へんかん", "Enter", 2);
    expect(memos.add).not.toHaveBeenCalled();
  });

  it("空のときの入力欄は、2行分の高さ(下に余分な空きを作らない)", async () => {
    await render(MemoForm);
    const style = getComputedStyle(textarea());
    const content =
      textarea().clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    expect(content).toBe(2 * parseFloat(style.lineHeight));
  });

  it("追加したら、入力欄の高さを元に戻す", async () => {
    await render(MemoForm);
    const empty = textarea().offsetHeight;
    await userEvent.fill(input, "1\n2\n3\n4\n5");
    expect(textarea().offsetHeight).toBeGreaterThan(empty);
    await userEvent.click(addButton);
    await expect.poll(() => textarea().offsetHeight).toBe(empty);
  });
});

// 取り消し・やり直しの決まり(区切り方・キー等)は、edit-history と EditHistoryButtons のテストで確かめている
describe("取り消し・やり直し", () => {
  const undoButton = page.getByRole("button", { name: "取り消し" });

  it("「画像を添付」の右に置く", async () => {
    await render(MemoForm);
    const attach = attachButton.element().getBoundingClientRect();
    const undo = undoButton.element().getBoundingClientRect();
    expect(undo.left).toBeCloseTo(attach.right, 0);
    expect(undo.top).toBeCloseTo(attach.top, 0);
  });

  it("取り消したことを、読み上げに伝える", async () => {
    await render(Announcer);
    await render(MemoForm);
    await input.click();
    await userEvent.keyboard("本文");
    await expectAnnounced("取り消しました。", () => undoButton.click());
  });

  it("打ってから取り消すと、打つ前の本文に戻し、追加する本文も戻す", async () => {
    await render(MemoForm);
    await input.click();
    await userEvent.keyboard("本文");
    await undoButton.click();
    await expect.element(input).toHaveValue("");
    await expect.element(addButton).toBeDisabled();
  });

  it("追加したら、履歴を消す(次のメモの編集に持ち越さない)", async () => {
    await render(MemoForm);
    await input.click();
    await userEvent.keyboard("本文");
    await userEvent.click(addButton);
    await expect.element(undoButton).toHaveAttribute("aria-disabled", "true");
  });

  it("打った本文を消して、画像だけを追加しても、履歴を消す(消した本文を、次のメモに出さないように)", async () => {
    resizeQuickly();
    await render(MemoForm);
    await input.click();
    await userEvent.keyboard("本文");
    await userEvent.clear(input);
    await expect.element(undoButton).toHaveAttribute("aria-disabled", "false");
    await userEvent.upload(fileInput, imageFile("a"));
    await userEvent.click(addButton);
    await expect.element(undoButton).toHaveAttribute("aria-disabled", "true");
  });
});

describe("追加しないとき", () => {
  it("空(空白・改行だけ)なら、ボタンを押せず、Ctrl+Enter でも追加しない", async () => {
    await render(MemoForm);
    await render(Announcer);
    const before = added.query();
    await userEvent.fill(input, " \n ");
    await expect.element(addButton).toBeDisabled();
    await pressEnterWith("Control");
    expect(memos.add).not.toHaveBeenCalled();
    expectNotAnnounced(before);
  });

  // 知らせの文と、いつ出すかの細かい所は、TooLongAlert のテストで確かめている
  it("長すぎるなら、注意を出し、ボタンを押せず、Ctrl+Enter でも追加しない", async () => {
    await render(MemoForm);
    await render(Announcer);
    const before = added.query();
    await userEvent.fill(input, "あ".repeat(MAX_BODY_LENGTH + 1));
    await expect.element(page.getByText("メモが長すぎます")).toBeVisible();
    await expect.element(addButton).toBeDisabled();
    await pressEnterWith("Control");
    expect(memos.add).not.toHaveBeenCalled();
    expectNotAnnounced(before);
  });

  it("長すぎる間は、入力欄に誤りの印を付け、知らせを説明として結び付ける(入力欄に戻ったときにも読まれる)", async () => {
    await render(MemoForm);
    const body = "あ".repeat(MAX_BODY_LENGTH + 1);
    await userEvent.fill(input, body);
    await expect.element(input).toHaveAttribute("aria-invalid", "true");
    await expect
      .element(input)
      .toHaveAccessibleDescription(
        `メモが長すぎます （${spokenLengthLabel(body, MAX_BODY_LENGTH)}）。`,
      );
    await userEvent.fill(input, "短い");
    await expect.element(input).toHaveAttribute("aria-invalid", "false");
    await expect.element(input).not.toHaveAttribute("aria-describedby");
  });

  it("上限ちょうどなら、追加できる", async () => {
    await render(MemoForm);
    await userEvent.fill(input, "あ".repeat(MAX_BODY_LENGTH));
    await expect.element(addButton).toBeEnabled();
  });
});

describe("開いたとき", () => {
  it("マウスが主の端末(PC)では、入力欄を選んでおく(すぐ書けるように)", async () => {
    await render(MemoForm);
    await expect.element(input).toHaveFocus();
  });

  it("スマホでは、入力欄を選ばない(開くたびにキーボードが出ないように)", async () => {
    vi.mocked(hasFinePointer).mockReturnValue(false);
    await render(MemoForm);
    await expect.element(input).not.toHaveFocus();
  });

  it("選ばないと渡されたら(画面を移って作り直したとき)、PC でも入力欄を選ばない", async () => {
    await render(MemoForm, { focusOnOpen: false });
    await expect.element(input).not.toHaveFocus();
  });
});

describe("画像を添付", () => {
  it("選ぶと縮めてサムネイルを出し、本文が空でも追加でき、付けた順に渡す。追加したらサムネイルを消す", async () => {
    await render(MemoForm);
    await userEvent.upload(fileInput, [await png("a.png", 40, 30), await png("b.png", 20, 50)]);
    await expect.poll(() => thumbnails.all().length, REAL_RESIZE_WAIT).toBe(2);
    await expect.element(addButton).toBeEnabled();

    await userEvent.click(addButton);
    const [body, categoryId, images] = vi.mocked(memos.add).mock.lastCall!;
    expect([body, categoryId]).toEqual(["", null]);
    // 本物の縮める処理を通った画像(大きさで、選んだ順を見分ける)
    expect(images!.map(({ width, height, type }) => ({ width, height, type }))).toEqual([
      { width: 40, height: 30, type: "image/webp" },
      { width: 20, height: 50, type: "image/webp" },
    ]);
    await expect.element(page.getByRole("list", { name: "添付する画像" })).not.toBeInTheDocument();
  });

  it("本文の欄に画像を貼ると、選んだときと同じく付ける", async () => {
    resizeQuickly();
    await render(MemoForm);
    expect(paste(await input.element(), [await png("a.png")])).toBe(true);
    await expect.poll(() => thumbnails.all().length).toBe(1);
    await userEvent.click(addButton);
    const [, , images] = vi.mocked(memos.add).mock.lastCall!;
    expect(images).toHaveLength(1);
  });

  it("書く欄に画像のファイルを落とすと、選んだときと同じく付ける。持って来ている間は点線で囲む", async () => {
    resizeQuickly();
    const { container } = await render(MemoForm);
    const form = container.querySelector("form")!;
    const file = await png("a.png");
    drag(form, "dragenter", [file]);
    await expect.poll(() => dropOutlined(form)).toBe(true);
    dropFiles(form, [file]);
    await expect.poll(() => thumbnails.all().length).toBe(1);
    await expect.poll(() => dropOutlined(form)).toBe(false);
  });

  it("添付する画像の縁に、カードのサムネイルと同じ線を出す(白い画像でも、どこにあるか分かるように)", async () => {
    resizeQuickly();
    await render(MemoForm);
    await userEvent.upload(fileInput, await png("a"));
    const button = page.getByRole("button", { name: "画像1を拡大表示" });
    await expect.element(button).toBeInTheDocument();
    const { borderColor, borderWidth, borderRadius } = getComputedStyle(button.element());
    expect([borderColor, borderWidth]).toEqual([lineColor(), "1px"]);
    const image = page.getByRole("img", { name: "添付する画像1" }).element();
    expect(borderRadius).toBe(getComputedStyle(image).borderRadius);
    expect(button.element().getBoundingClientRect().toJSON()).toEqual(
      image.getBoundingClientRect().toJSON(),
    );
  });

  it("添付する画像を押すと、その画像から、添付する画像を並べて大きく見る(縮めた大きい画像で)", async () => {
    resizeQuickly();
    await render(MemoForm);
    try {
      await userEvent.upload(fileInput, [await png("a"), await png("b")]);
      await userEvent.click(page.getByRole("button", { name: "画像2を拡大表示" }));
      const { items, start } = viewer.current!;
      expect(start).toBe(1);
      expect(
        await Promise.all(items.map(async (item) => "blob" in item && (await item.blob.text()))),
      ).toEqual(["a-large", "b-large"]);
    } finally {
      viewer.close();
    }
  });

  it("「外す」を押した画像は、渡さない", async () => {
    resizeQuickly();
    await render(MemoForm);
    await userEvent.upload(fileInput, [await png("a"), await png("b"), await png("c")]);
    await userEvent.click(page.getByRole("button", { name: "画像2を削除" }));
    await expect.poll(() => thumbnails.all().length).toBe(2);
    await userEvent.click(addButton);
    expect(await addedNames()).toEqual(["a", "c"]);
  });

  it("画像を外したら、読み上げに伝える(隣の「×」に移ると、番号が詰まって同じ名前を読み、何も起きなかったように聞こえるため)。続けて外しても、また伝える", async () => {
    resizeQuickly();
    await render(MemoForm);
    await render(Announcer);
    await userEvent.upload(fileInput, [await png("a"), await png("b")]);
    const remove = () => userEvent.click(page.getByRole("button", { name: "画像1を削除" }));
    await expectAnnounced("画像を削除しました。", remove);
    await expectAnnounced("画像を削除しました。", remove);
  });

  it("キーボードで「×」を押して外したら、隣の画像の「×」、なくなったら入力欄を選ぶ(続けて外せるように)", async () => {
    resizeQuickly();
    await render(MemoForm);
    await userEvent.upload(fileInput, [await png("a"), await png("b")]);
    await expect.poll(() => thumbnails.all().length).toBe(2);
    page.getByRole("button", { name: "画像1を削除" }).element().focus();
    await userEvent.keyboard("{Enter}");
    // 残った画像が1枚目になる
    await expect.element(page.getByRole("button", { name: "画像1を削除" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(input).toHaveFocus();
  });

  it("スマホでは、キーボードで最後の画像を外したら、入力欄ではなく「画像を添付」を選ぶ(キーボードが出るため)", async () => {
    vi.mocked(hasFinePointer).mockReturnValue(false);
    resizeQuickly();
    await render(MemoForm);
    await userEvent.upload(fileInput, [await png("a")]);
    await expect.poll(() => thumbnails.all().length).toBe(1);
    page.getByRole("button", { name: "画像1を削除" }).element().focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(attachButton).toHaveFocus();
  });

  // 知らせの文は ResizeStatus のテストで確かめている
  it("縮めている間は追加できず(Ctrl+Enter でも)、添付していると伝える。縮め終えたら追加できる", async () => {
    const { promise, resolve: finish } = Promise.withResolvers<ResizedImage>();
    vi.mocked(resizeImage).mockReturnValue(promise);
    await render(MemoForm);
    await userEvent.fill(input, "本文");
    await userEvent.upload(fileInput, [await png("a")]);
    await expect
      .element(page.getByRole("status").getByText("画像を添付しています…"))
      .toBeInTheDocument();
    await expect.element(addButton).toBeDisabled();
    await pressEnterWith("Control");
    expect(memos.add).not.toHaveBeenCalled();

    finish(resized("a"));
    await expect.element(addButton).toBeEnabled();
  });

  it("選んですぐ画像の場所を空け、縮め終えても「追加」を動かさない(ほかのボタンを押そうとした所に来ないように)", async () => {
    const { opened, open } = gate();
    vi.mocked(resizeImage).mockImplementation(async (file) => {
      await opened;
      return resizeByName(file);
    });
    const { container } = await render(MemoForm);
    // 2行に折り返す幅
    container.style.width = "296px";
    const addTop = () => addButton.element().getBoundingClientRect().top;
    const before = addTop();
    await userEvent.upload(
      fileInput,
      Array.from({ length: 5 }, (_, i) => imageFile(`${i}.png`)),
    );
    await expect.poll(addTop).toBeGreaterThan(before);
    const waiting = addTop();
    // 中が空の並びは、読み上げに出さない
    const list = page.getByRole("list", { name: "添付する画像" });
    await expect.element(list).not.toBeInTheDocument();
    open();
    await expect.poll(() => thumbnails.all()).toHaveLength(5);
    await expect.element(list).toBeInTheDocument();
    expect(addTop()).toBe(waiting);
  });

  it("待っている画像の枠は、サムネイルと同じ縁の線を付け、画像と並んでいても読み上げに出さない", async () => {
    resizeQuickly();
    await render(MemoForm);
    await userEvent.upload(fileInput, [imageFile("a.png")]);
    await expect.poll(() => thumbnails.all()).toHaveLength(1);
    vi.mocked(resizeImage).mockReturnValue(new Promise(() => {}));
    await userEvent.upload(fileInput, [imageFile("b.png")]);
    const list = page.getByRole("list", { name: "添付する画像" });
    const slots = list.getByRole("listitem", { includeHidden: true });
    await expect.poll(() => slots.all()).toHaveLength(2);
    expect(list.getByRole("listitem").all()).toHaveLength(1);
    const { borderColor, borderWidth } = getComputedStyle(slots.nth(1).element());
    expect([borderColor, borderWidth]).toEqual([lineColor(), "1px"]);
  });

  it("今縮めている画像の枠にだけ、回る印を出す。続けて選んだ画像の枠には、順番が来てから出す", async () => {
    const first = Promise.withResolvers<ResizedImage>();
    vi.mocked(resizeImage)
      .mockReturnValueOnce(first.promise)
      .mockReturnValue(new Promise(() => {}));
    await render(MemoForm);
    await userEvent.upload(fileInput, [imageFile("a.png")]);
    await userEvent.upload(fileInput, [imageFile("b.png"), imageFile("c.png")]);
    const slots = page
      .getByRole("list", { name: "添付する画像", includeHidden: true })
      .getByRole("listitem", { includeHidden: true });
    const spinning = () => slots.elements().map((slot) => spinner(slot) !== null);
    await expect.poll(spinning).toEqual([true, false, false]);
    first.resolve(resized("a.png"));
    await expect.poll(() => thumbnails.all()).toHaveLength(1);
    expect(spinning()).toEqual([false, true, false]);
  });

  it("「追加」を選んだまま、画像を落として縮め始めたら、入力欄を選ぶ(押せなくなった「追加」から、選択がページの頭に落ちないように)", async () => {
    vi.mocked(resizeImage).mockReturnValue(new Promise(() => {}));
    await render(MemoForm);
    await userEvent.fill(input, "本文");
    (addButton.element() as HTMLButtonElement).focus();
    dropFiles(textarea(), [await png("a")]);
    await expect.element(addButton).toBeDisabled();
    await expect.element(input).toHaveFocus();
  });

  it("スマホでは、「追加」を選んだまま押せなくなったら、入力欄ではなく「画像を添付」を選ぶ(キーボードが出るため)", async () => {
    vi.mocked(hasFinePointer).mockReturnValue(false);
    vi.mocked(resizeImage).mockReturnValue(new Promise(() => {}));
    await render(MemoForm);
    await userEvent.fill(input, "本文");
    (addButton.element() as HTMLButtonElement).focus();
    dropFiles(textarea(), [await png("a")]);
    await expect.element(addButton).toBeDisabled();
    await expect.element(attachButton).toHaveFocus();
  });

  it("付けられなかった画像を、名前を添えて伝える(本物の縮める処理で、読めないファイル)", async () => {
    await render(MemoForm);
    const text = new File(["not an image"], "memo.txt", { type: "text/plain" });
    await userEvent.upload(fileInput, [text, await png("a.png")]);
    // 知らせの文は attachments のテストで確かめている。ここは、読めなかったファイルの名前を伝えているか
    await expect.element(imageErrors).toBeInTheDocument();
    expect(imageErrors.element().textContent).toContain("memo.txt");
    await expect.poll(() => thumbnails.all().length, REAL_RESIZE_WAIT).toBe(1);
  });

  it("追加した後に端末に保存できなかった画像を、名前を添えて伝える", async () => {
    resizeQuickly();
    await render(MemoForm);
    await userEvent.upload(fileInput, [imageFile("a.png"), imageFile("b.png")]);
    await expect.poll(() => thumbnails.all().length).toBe(2);
    await userEvent.click(addButton);
    const [, , images, options] = vi.mocked(memos.add).mock.lastCall!;
    options!.onUnsaved!([images![1]]);
    // 知らせの文は attachments のテストで確かめている。ここは、保存できなかった画像の名前を伝えているか
    await expect.element(imageErrors).toBeInTheDocument();
    expect(imageErrors.element().textContent).toContain("b.png");
    expect(imageErrors.element().textContent).not.toContain("a.png");
  });
});

// 本文と、画像1枚の書きかけ
function draftOf(body: string, image: string): Draft {
  const draft = new Draft(null);
  draft.body = body;
  draft.attachments.restore([{ id: image, ...resized(image) }]);
  return draft;
}

describe("書きかけ", () => {
  it("この画面の書きかけの続きから始め、取り消しの履歴は持ち越さない", async () => {
    fakeDrafts.open.mockReturnValueOnce(draftOf("一行目\n二行目\n三行目", "a"));
    await render(MemoForm, { categoryId: "c1" });
    expect(fakeDrafts.open).toHaveBeenCalledExactlyOnceWith("c1");
    await expect.element(input).toHaveValue("一行目\n二行目\n三行目");
    await expect.poll(() => thumbnails.all().length).toBe(1);
    await expect.element(page.getByRole("button", { name: "取り消し" })).toBeDisabled();
    // 続きがあれば、ほかのタブが残したものは引き取らない
    expect(fakeDrafts.claim).not.toHaveBeenCalled();
  });

  it("追加したら、書きかけと、付けた画像の ID をそのまま渡し、書きかけを空にする", async () => {
    const draft = draftOf("本文", "a");
    const { id } = draft;
    fakeDrafts.open.mockReturnValueOnce(draft);
    await render(MemoForm);
    await userEvent.click(addButton);
    expect(vi.mocked(memos.add).mock.lastCall![3]?.id).toBe(id);
    expect(fakeDrafts.added).toHaveBeenCalledExactlyOnceWith(draft);
    await expect.element(input).toHaveValue("");
    expect(vi.mocked(memos.add).mock.lastCall![2]).toMatchObject([{ id: "a" }]);
  });

  it("書く欄が消えたら、書きかけを閉じる(空なら片付けるように)", async () => {
    const draft = draftOf("本文", "a");
    fakeDrafts.open.mockReturnValueOnce(draft);
    const { unmount } = await render(MemoForm, { focusOnOpen: false });
    unmount();
    expect(fakeDrafts.close).toHaveBeenCalledExactlyOnceWith(draft, expect.any(Function));
  });

  it("空なら、閉じたタブが残した書きかけを引き取り(空の方は片付ける)、本文の高さに合わせる", async () => {
    const blank = new Draft("c1");
    fakeDrafts.open.mockReturnValueOnce(blank);
    fakeDrafts.claim.mockResolvedValueOnce(draftOf("行\n".repeat(10), "a"));
    await render(MemoForm, { categoryId: "c1" });
    await expect.element(input).toHaveValue("行\n".repeat(10));
    expect(fakeDrafts.claim).toHaveBeenCalledExactlyOnceWith("c1", undefined);
    expect(fakeDrafts.close).toHaveBeenCalledExactlyOnceWith(blank, expect.any(Function));
    // 片付けた書きかけの知らせは、画面の下に出す
    await render(NotAttached);
    fakeDrafts.close.mock.lastCall![1]("a: 理由。");
    await expect
      .element(page.getByText("追加したメモに添付できなかった画像があります。a: 理由。"))
      .toBeInTheDocument();
    await expect.poll(() => thumbnails.all().length).toBe(1);
    await expect.poll(() => textarea().clientHeight).toBe(textarea().scrollHeight);
    await expect.element(input).toHaveFocus();
    await expect.element(page.getByRole("button", { name: "取り消し" })).toBeDisabled();
  });

  it("追加した後は空のままにし、ほかの書きかけをすぐには出さない(追加したメモと間違えないように)", async () => {
    fakeDrafts.open.mockReturnValueOnce(draftOf("本文", "a"));
    fakeDrafts.claim.mockResolvedValue(draftOf("残っていた", "b"));
    await render(MemoForm);
    await userEvent.click(addButton);
    await quietPeriod();
    await expect.element(input).toHaveValue("");
    expect(fakeDrafts.claim).not.toHaveBeenCalled();
  });

  it("引き取るものが、もう出している書きかけなら(付けられなかった画像の知らせだけがある)、そのまま出しておく", async () => {
    vi.mocked(resizeImage).mockRejectedValueOnce(new Error("broken"));
    silenceErrors();
    const draft = new Draft(null);
    await draft.attachments.add([imageFile("a.png")]);
    fakeDrafts.open.mockReturnValueOnce(draft);
    fakeDrafts.claim.mockResolvedValue(draft);
    await render(MemoForm);
    await quietPeriod();
    await expect.element(imageErrors).toBeInTheDocument();
  });

  // 高さを合わせる入力欄がなくて投げれば、テストの実行が失敗する
  it("引き取る間に書く欄が消えても、エラーにしない", async () => {
    const { promise, resolve } = Promise.withResolvers<Draft>();
    fakeDrafts.claim.mockReturnValueOnce(promise);
    const { unmount } = await render(MemoForm);
    unmount();
    resolve(draftOf("残っていた", "a"));
    await quietPeriod();
  });

  it("引き取る間に打ち始めていたら、打った方を残す", async () => {
    const { promise, resolve } = Promise.withResolvers<Draft>();
    fakeDrafts.claim.mockReturnValueOnce(promise);
    await render(MemoForm);
    await userEvent.type(input, "打った");
    resolve(draftOf("残っていた", "a"));
    await quietPeriod();
    await expect.element(input).toHaveValue("打った");
    expect(thumbnails.all()).toHaveLength(0);
  });

  it("引き取る間に画像を付け始めていたら、縮めている途中でも、付けた方を残す", async () => {
    const claiming = Promise.withResolvers<Draft>();
    const resizing = Promise.withResolvers<ResizedImage>();
    fakeDrafts.claim.mockReturnValueOnce(claiming.promise);
    vi.mocked(resizeImage).mockReturnValueOnce(resizing.promise);
    await render(MemoForm);
    await userEvent.upload(fileInput, [await png("b")]);
    claiming.resolve(draftOf("残っていた", "a"));
    await quietPeriod();
    resizing.resolve(resized("b"));
    await expect.poll(() => thumbnails.all().length).toBe(1);
    await expect.element(input).toHaveValue("");
  });

  it("続きの書きかけが、画像を縮めている途中だけでも、ほかのものは引き取らない", async () => {
    vi.mocked(resizeImage).mockReturnValue(new Promise(() => {}));
    const draft = new Draft(null);
    void draft.attachments.add([await png("a")]);
    fakeDrafts.open.mockReturnValueOnce(draft);
    await render(MemoForm);
    await quietPeriod();
    expect(fakeDrafts.claim).not.toHaveBeenCalled();
  });

  it("カテゴリを読み終えるのを待たずに引き取る(打ち始める前に出すため)", async () => {
    fakeCategories.loaded = false;
    fakeDrafts.claim.mockResolvedValueOnce(draftOf("残っていた", "a"));
    await render(MemoForm);
    await expect.element(input).toHaveValue("残っていた");
  });

  it("引き取るものがなければ、カテゴリを読み終えたときに、もう一度引き取る(消えたカテゴリのものか、やっと分かるため)", async () => {
    fakeCategories.loaded = false;
    await render(MemoForm);
    await expect.poll(() => fakeDrafts.claim).toHaveBeenCalledOnce();
    fakeDrafts.claim.mockResolvedValueOnce(draftOf("残っていた", "a"));
    fakeCategories.loaded = true;
    await expect.element(input).toHaveValue("残っていた");
  });

  it("サーバのカテゴリを初めて受け取ったときも、もう一度引き取る(消えたカテゴリのものか、やっと分かるため)", async () => {
    fakeCategories.received = false;
    await render(MemoForm);
    await expect.poll(() => fakeDrafts.claim).toHaveBeenCalledOnce();
    fakeDrafts.claim.mockResolvedValueOnce(draftOf("残っていた", "a"));
    fakeCategories.received = true;
    await expect.element(input).toHaveValue("残っていた");
  });

  it("引き取る間にカテゴリが消えても、引き取ったものを出す", async () => {
    const { promise, resolve } = Promise.withResolvers<Draft>();
    fakeDrafts.claim.mockReturnValueOnce(promise);
    fakeCategories.list = [category("c1", "買い物")];
    await render(MemoForm);
    fakeCategories.list = [];
    fakeCategories.removed += 1;
    await expect.poll(() => fakeDrafts.claim).toHaveBeenCalledTimes(2);
    resolve(draftOf("残っていた", "a"));
    await expect.element(input).toHaveValue("残っていた");
  });

  it("開いた後にカテゴリが足されただけなら、引き取らない(書こうとしている欄に、関わりのない書きかけが急に出ないように)", async () => {
    await render(MemoForm);
    await expect.poll(() => fakeDrafts.claim).toHaveBeenCalledOnce();
    fakeCategories.list = [category("c1", "買い物")];
    await quietPeriod();
    expect(fakeDrafts.claim).toHaveBeenCalledOnce();
  });

  it("開いた後にカテゴリが消えたら、もう一度引き取る(そのカテゴリの書きかけが、全てのメモに移るため)", async () => {
    fakeCategories.list = [category("c1", "買い物")];
    await render(MemoForm);
    await expect.poll(() => fakeDrafts.claim).toHaveBeenCalledOnce();
    fakeDrafts.claim.mockResolvedValueOnce(draftOf("残っていた", "a"));
    fakeCategories.list = [];
    fakeCategories.removed += 1;
    await expect.element(input).toHaveValue("残っていた");
    // 前からあった、全てのメモの書きかけは引き取らない
    expect(fakeDrafts.claim).toHaveBeenLastCalledWith(null, { moved: true });
  });
});

// 見ていたカテゴリがほかで消されて、全てのメモに移るとき(渡し方は deleted-elsewhere のテスト、いつ渡すかは CategoryPage のテストで確かめている)
describe("書いている途中で選んでいる所", () => {
  beforeEach(() => {
    takeFormFocus();
  });

  it("書きかけが空なら、入力欄を選んでいても、ないと答える", async () => {
    const { component } = await render(MemoForm, { categoryId: "c1" });
    await expect.element(input).toHaveFocus();
    expect(component.handOverFocus()).toBeUndefined();
  });

  it("縮めている途中の画像だけでも、書いている途中とみなす", async () => {
    vi.mocked(resizeImage).mockReturnValue(new Promise(() => {}));
    const { component } = await render(MemoForm, { categoryId: "c1" });
    await userEvent.upload(fileInput, [await png("a")]);
    textarea().focus();
    expect(component.handOverFocus()).toMatchObject({ selectionStart: 0, selectionEnd: 0 });
  });

  it("書く欄を選んでいなければ、ないと答える", async () => {
    const { component } = await render(MemoForm, { categoryId: "c1" });
    await input.fill("書きかけ");
    focusStandIn();
    expect(component.handOverFocus()).toBeUndefined();
  });

  it.each([
    ["PC で、入力欄を選んでいたなら、入力欄", true, input, input],
    ["PC で、ボタンを選んでいたなら、「画像を添付」", true, addButton, attachButton],
    ["スマホで、入力欄を選んでいたなら、入力欄", false, input, input],
    ["スマホで、ボタンを選んでいたなら、「画像を添付」", false, addButton, attachButton],
  ])("%sを、移った先の書く欄で選ぶ", async (_, finePointer, before, after) => {
    vi.mocked(hasFinePointer).mockReturnValue(finePointer);
    const { component, unmount } = await render(MemoForm, { categoryId: "c1" });
    await input.fill("書きかけ");
    (before.element() as HTMLElement).focus();
    leaveDeletedCategory(component.handOverFocus());
    unmount();
    await render(MemoForm, { focusOnOpen: false });
    await expect.element(after).toHaveFocus();
    expect(takeFormFocus()).toBeUndefined();
  });

  it.each([
    ["カーソルの位置", 2, 2, "none"],
    ["選んでいた範囲", 1, 3, "forward"],
    ["後ろから選んでいた範囲", 1, 3, "backward"],
  ] as const)(
    "%sを、移った先の書く欄でもそのままにする(続けて打ったものが、同じ所に入るように)",
    async (_, start, end, direction) => {
      const draft = new Draft("c1");
      draft.body = "書きかけ";
      fakeDrafts.open.mockReturnValue(draft);
      const { component, unmount } = await render(MemoForm, { categoryId: "c1" });
      textarea().focus();
      textarea().setSelectionRange(start, end, direction);
      // ブラウザによっては、向きのない選択を forward と答える
      const { selectionDirection } = textarea();
      leaveDeletedCategory(component.handOverFocus());
      unmount();
      await render(MemoForm, { focusOnOpen: false });
      await expect.element(input).toHaveFocus();
      expect([
        textarea().selectionStart,
        textarea().selectionEnd,
        textarea().selectionDirection,
      ]).toEqual([start, end, selectionDirection]);
    },
  );

  it("長い本文の頭を書いていたなら、移った先でも、本文の終わりまでスクロールしない", async () => {
    const draft = new Draft("c1");
    draft.body = "行\n".repeat(100);
    fakeDrafts.open.mockReturnValue(draft);
    const { component, unmount } = await render(MemoForm, { categoryId: "c1" });
    textarea().focus();
    textarea().setSelectionRange(1, 1);
    leaveDeletedCategory(component.handOverFocus());
    unmount();
    await render(MemoForm, { focusOnOpen: false });
    await expect.element(input).toHaveFocus();
    await nextFrame();
    expect(textarea().offsetHeight).toBeGreaterThan(innerHeight);
    expect(scrollY).toBe(0);
  });

  it("カテゴリの書く欄は、受け取らない(全てのメモに移ったときだけ続ける)", async () => {
    leaveDeletedCategory("button");
    await render(MemoForm, { categoryId: "c2", focusOnOpen: false });
    await expect.element(attachButton).not.toHaveFocus();
    expect(takeFormFocus()).toBe("button");
  });
});

describe("指で押す大きさ", () => {
  const height = (element: Element) => element.getBoundingClientRect().height;

  it("指で触る端末(スマホ)では、追加も、左のボタンと同じく指で押す高さにする", async () => {
    await emulateTouchScreen();
    await render(MemoForm);
    expect(height(addButton.element())).toBe(touchSize());
  });

  it("マウスが主の端末(PC)では、追加は低いまま(並びを詰めておく)", async () => {
    await render(MemoForm);
    expect(height(addButton.element())).toBeLessThan(touchSize());
  });

  // 書く欄の幅は、幅 320px・400px のスマホでの幅(文字が2倍なら、画面の余白も2倍の 24px ずつ)
  it.each([272, 352])(
    "文字を2倍にしたスマホ(書く欄の幅 %ipx)でも、下の列のボタンは、書く欄の中に収まり、重ならない",
    async (width) => {
      await emulateTouchScreen();
      await setBrowserTextSize(32);
      const { container } = await render(MemoForm);
      container.style.width = `${width}px`;
      const form = input.element().closest("form")!;
      const buttons = [...form.querySelectorAll("button")].map((button) =>
        button.getBoundingClientRect(),
      );
      expect(buttons).toHaveLength(4);
      for (const [i, button] of buttons.entries()) {
        expect(button.right).toBeLessThan(form.getBoundingClientRect().right);
        for (const other of buttons.slice(i + 1)) expect(overlaps(button, other)).toBe(false);
      }
    },
  );

  it("文字を2倍にしたスマホで1行に収まらなければ、左のボタンは1行のまま、追加を次の行の右に回す", async () => {
    await emulateTouchScreen();
    await setBrowserTextSize(32);
    const { container } = await render(MemoForm);
    container.style.width = "352px";
    const [attach, undo, redo, add] = [
      attachButton,
      page.getByRole("button", { name: "取り消し" }),
      page.getByRole("button", { name: "やり直し" }),
      addButton,
    ].map((button) => button.element().getBoundingClientRect());
    expect([undo.top, redo.top]).toEqual([attach.top, attach.top]);
    expect(add.top).toBeGreaterThanOrEqual(attach.bottom);
    const form = input.element().closest("form")!.getBoundingClientRect();
    expect(form.right - add.right).toBeCloseTo(1 + spacing("card"), 0);
  });
});

// ほかの端末からメモが届いても、書いている間は書く欄を動かさないための印(rows-in-view.ts)
it("本文か画像がある間・画像を縮めている間だけ、書きかけの印を付ける", async () => {
  const { promise, resolve: finish } = Promise.withResolvers<ResizedImage>();
  vi.mocked(resizeImage).mockReturnValueOnce(promise);
  await render(MemoForm);
  const marked = () => document.querySelector("form[data-half-written]") !== null;
  expect(marked()).toBe(false);
  await userEvent.type(input, "あ");
  expect(marked()).toBe(true);
  await userEvent.clear(input);
  expect(marked()).toBe(false);
  await userEvent.upload(fileInput, imageFile("a"));
  await expect.poll(marked).toBe(true);
  finish(resized("a"));
  await expect.element(thumbnails).toBeInTheDocument();
  expect(marked()).toBe(true);
});
