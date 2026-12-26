import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { hasSelectedFrame, lineColor } from "../../test/color";
import { MAX_BODY_LENGTH, spokenLengthLabel } from "#shared/memo";
import { pressKeyWhileComposing } from "../../test/ime";
import { paste } from "../../test/paste";
import { drag, dropFiles, dropOutlined } from "../../test/drop";
import { resizeImage, type ResizedImage } from "../images/resize";
import { imageFile, nameOf, png, resizeByName, resized } from "../../test/images";
import { REAL_RESIZE_WAIT } from "../../test/wait";
import { spacing } from "../../test/spacing";
import MemoForm from "./MemoForm.svelte";
import { viewer } from "../images/viewer/viewer.svelte";
import { memos } from "./memos.svelte";
import { hasFinePointer } from "../focus/pointer";
import { focusStandIn } from "../../test/stand-in";
import { allowFocusLoss } from "../../test/focus-guard";
import Announcer from "../ui/Announcer.svelte";
import { expectAnnounced } from "../../test/announced";
import { leaveDeletedCategory, takeDraft } from "../categories/deleted-elsewhere";
import { Attachments } from "../images/attach/attachments.svelte";
import { memo } from "#shared/test/memo";
import { emulateTouchScreen, touchSize } from "../../test/touch";

// マウスが主の端末(PC)か。開いたとき・追加したときに入力欄を選ぶかが変わる(見分け方は pointer のテストで確かめている)
vi.mock("../focus/pointer", () => ({ hasFinePointer: vi.fn(() => true) }));

// 書いたメモの行き先。端末の保存・送信は、memos の結合テストで確かめている
vi.mock("./memos.svelte", () => ({ memos: { add: vi.fn() } }));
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

function textarea(): HTMLTextAreaElement {
  return input.element() as HTMLTextAreaElement;
}

// modifier(Control・Meta)を押したまま、Enter を押す
function pressEnterWith(modifier: string) {
  return userEvent.keyboard(`{${modifier}>}{Enter}{/${modifier}}`);
}

beforeEach(() => {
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
    expect(memos.add).toHaveBeenCalledExactlyOnceWith("本文", null, [], expect.any(Function));
    await expect.element(input).toHaveValue("");
    await expect.element(input).toHaveFocus();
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
    expect(memos.add).toHaveBeenCalledExactlyOnceWith("本文", "c1", [], expect.any(Function));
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
    expect(memos.add).toHaveBeenCalledExactlyOnceWith("本文", null, [], expect.any(Function));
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
      .toHaveAccessibleDescription(`メモが長すぎます （${spokenLengthLabel(body)}）。`);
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

  // 縮めている間に画像を選べないことと知らせの文は、ImagePicker のテストで確かめている
  it("縮めている間は追加できず(Ctrl+Enter でも)、縮めていると伝える。縮め終えたら追加できる", async () => {
    const { promise, resolve: finish } = Promise.withResolvers<ResizedImage>();
    vi.mocked(resizeImage).mockReturnValue(promise);
    await render(MemoForm);
    await userEvent.fill(input, "本文");
    await userEvent.upload(fileInput, [await png("a")]);
    await expect
      .element(page.getByRole("status").getByText("画像を縮小しています…"))
      .toBeInTheDocument();
    await expect.element(addButton).toBeDisabled();
    await pressEnterWith("Control");
    expect(memos.add).not.toHaveBeenCalled();

    finish(resized("a"));
    await expect.element(addButton).toBeEnabled();
    await expect.element(attachButton).toBeEnabled();
    await expect.element(fileInput).toBeEnabled();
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
    const [, , images, onUnsaved] = vi.mocked(memos.add).mock.lastCall!;
    onUnsaved!([images![1]]);
    // 知らせの文は attachments のテストで確かめている。ここは、保存できなかった画像の名前を伝えているか
    await expect.element(imageErrors).toBeInTheDocument();
    expect(imageErrors.element().textContent).toContain("b.png");
    expect(imageErrors.element().textContent).not.toContain("a.png");
  });

  it("書く欄が消えたら、付けた画像のサムネイルの URL を片付ける", async () => {
    // 選んでいる書く欄ごと消すため
    allowFocusLoss();
    resizeQuickly();
    const revoked = vi.spyOn(URL, "revokeObjectURL");
    const { unmount } = await render(MemoForm);
    await userEvent.upload(fileInput, [await png("a")]);
    await expect.poll(() => thumbnails.all().length).toBe(1);
    const { src } = thumbnails.element() as HTMLImageElement;
    unmount();
    expect(revoked).toHaveBeenCalledExactlyOnceWith(src);
  });
});

// 見ていたカテゴリがほかで消されて、全てのメモに移るとき(渡し方は deleted-elsewhere のテスト、いつ渡すかは CategoryPage のテストで確かめている)
describe("カテゴリが消されて、書きかけを渡すとき", () => {
  beforeEach(() => {
    takeDraft();
  });

  it("空なら、渡さない", async () => {
    const { component } = await render(MemoForm, { categoryId: "c1" });
    expect(component.handOver()).toBeUndefined();
  });

  it("本文・画像と、書く欄を選んでいたかを渡し、消えても画像は片付けない(受け取る書く欄が使うため)", async () => {
    // 選んでいる書く欄ごと消すため(移った先の書く欄が選び直すのは、App のテストで確かめている)
    allowFocusLoss();
    resizeQuickly();
    const revoked = vi.spyOn(URL, "revokeObjectURL");
    const { component, unmount } = await render(MemoForm, { categoryId: "c1" });
    await input.fill("書きかけ");
    await userEvent.upload(fileInput, [await png("a")]);
    await expect.poll(() => thumbnails.all().length).toBe(1);
    const draft = component.handOver()!;
    expect(draft.body).toBe("書きかけ");
    expect(draft.focused).toBe("text");
    expect(await Promise.all(draft.attachments.images.map(nameOf))).toEqual(["a"]);
    unmount();
    expect(revoked).not.toHaveBeenCalled();
    draft.attachments.dispose();
  });

  it("縮めている途中の画像だけでも渡し、縮め終えた画像は、受け取った書く欄に出る", async () => {
    const { promise, resolve: finish } = Promise.withResolvers<ResizedImage>();
    vi.mocked(resizeImage).mockReturnValue(promise);
    const { component, unmount } = await render(MemoForm, { categoryId: "c1" });
    await userEvent.upload(fileInput, [await png("a")]);
    leaveDeletedCategory(component.handOver());
    unmount();
    await render(MemoForm);
    finish(resized("a"));
    await expect.poll(() => thumbnails.all().length).toBe(1);
    await userEvent.click(addButton);
    expect(await addedNames()).toEqual(["a"]);
  });

  it.each([
    ["入力欄を選んでいたなら(キーボードが出ている)、入力欄", input, input],
    ["ボタンを選んでいたなら、「画像を添付」(キーボードが出るため)", addButton, attachButton],
  ])("スマホで、%sを、受け取った書く欄で選ぶ", async (_, before, after) => {
    vi.mocked(hasFinePointer).mockReturnValue(false);
    const { component, unmount } = await render(MemoForm, { categoryId: "c1" });
    await input.fill("書きかけ");
    (before.element() as HTMLElement).focus();
    leaveDeletedCategory(component.handOver());
    unmount();
    await render(MemoForm, { focusOnOpen: false });
    await expect.element(input).toHaveValue("書きかけ");
    await expect.element(after).toHaveFocus();
  });

  it("書く欄を選んでいなかったなら、選んでいなかったと渡す", async () => {
    const { component } = await render(MemoForm, { categoryId: "c1" });
    await input.fill("書きかけ");
    focusStandIn();
    expect(component.handOver()!.focused).toBe(false);
  });

  it("全てのメモの書く欄は、渡された本文・画像を続け、選んでいたなら、スマホでも入力欄を選ぶ。取り消しの履歴は持ち越さない", async () => {
    vi.mocked(hasFinePointer).mockReturnValue(false);
    resizeQuickly();
    const attachments = new Attachments();
    await attachments.add([await png("a")]);
    leaveDeletedCategory({ body: "書きかけ", attachments, focused: "text" });
    await render(MemoForm, { focusOnOpen: false });
    await expect.element(input).toHaveValue("書きかけ");
    await expect.element(input).toHaveFocus();
    await expect.poll(() => thumbnails.all().length).toBe(1);
    await expect.element(page.getByRole("button", { name: "取り消し" })).toBeDisabled();
    expect(takeDraft()).toBeUndefined();
  });

  it("選んでいなかったなら、入力欄を選ばない", async () => {
    leaveDeletedCategory({ body: "書きかけ", attachments: new Attachments(), focused: false });
    await render(MemoForm, { focusOnOpen: false });
    await expect.element(input).toHaveValue("書きかけ");
    await expect.element(input).not.toHaveFocus();
  });

  it("カテゴリの書く欄は、受け取らない(全てのメモに移ったときだけ続ける)", async () => {
    const attachments = new Attachments();
    leaveDeletedCategory({ body: "書きかけ", attachments, focused: false });
    await render(MemoForm, { categoryId: "c2" });
    await expect.element(input).toHaveValue("");
    expect(takeDraft()?.attachments).toBe(attachments);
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
});
