import { describe, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { hasSelectedFrame, isErrorColor, lineColor } from "../../../test/color";
import type { Memo } from "#shared/memo";
import { memo, memoImage } from "#shared/test/memo";
import { lines } from "../../../test/lines";
import { overlaps } from "../../../test/overlaps";
import { pressArea } from "../../../test/press-area";
import { spacing } from "../../../test/spacing";
import TrashCard from "./TrashCard.svelte";
import { LONG_MEMO_NAME_LENGTH, MEMO_NAME_LENGTH } from "./memo-name";
import { loadImage } from "../../images/load";
import { memos } from "../memos.svelte";
import { syncStatus } from "../../sync/sync-status.svelte";
import { tooltipText } from "../../../test/tooltip";
import { emulateTouchScreen, touchSize } from "../../../test/touch";
import { expectAnnounced } from "../../../test/announced";
import { isVisuallyHidden } from "../../../test/visually-hidden";
import Announcer from "../../ui/Announcer.svelte";

// メモの状態の変え方。端末の保存・送信は、src/lib/memos/memos.integration.test.ts で確かめている
vi.mock("../memos.svelte", () => ({
  memos: {
    updateBody: vi.fn(),
    restore: vi.fn(),
    deleteForever: vi.fn(),
  } satisfies Partial<typeof memos>,
}));

// 画像の読み方。カードのサムネイルは CardThumbnails のテストで確かめているため、ここではまだないことにする(端末の保存・サーバに触らないように)
vi.mock("../../images/load", () => ({ loadImage: vi.fn(async () => undefined) }));

// 送れるのを待っているか。いつ待っているとするかは、sync-status の結合テストで確かめている
vi.mock("../../sync/sync-status.svelte", () => ({
  syncStatus: { isWaiting: vi.fn(() => false) } satisfies Partial<typeof syncStatus>,
}));

const ID = "00000000-0000-4000-8000-000000000001";
const body = page.getByRole("textbox", { name: "メモ" });
const restoreButton = page.getByRole("button", { name: /^「.*」を復元$/ });
const deleteButton = page.getByRole("button", { name: /^「.*」を完全削除$/ });
const showAll = page.getByRole("button", { name: /を全て表示$/ });

async function shown(text: string, images: Memo["images"] = []) {
  await render(TrashCard, { memo: memo(ID, text, { trashedAt: 1, images }) });
}

it("本文は読むだけで、書き換えられない(直すときは、戻してから直す)", async () => {
  await shown("本文");
  await expect.element(body).toHaveValue("本文");
  await expect.element(body).toHaveAttribute("readonly");
  await userEvent.type(body, "足す");
  await expect.element(body).toHaveValue("本文");
  expect(memos.updateBody).not.toHaveBeenCalled();
});

it("枠の線は、全てのメモのカードと同じく、いつもの線。本文を選んでいる間は、選んでいる所の枠にする", async () => {
  await shown("本文");
  const card = page.getByRole("article").element();
  expect(getComputedStyle(card).borderTopColor).toBe(lineColor());
  expect(hasSelectedFrame(card)).toBe(false);
  (body.element() as HTMLTextAreaElement).focus();
  expect(hasSelectedFrame(card)).toBe(true);
});

it("「復元」「完全削除」は、本文の右上に並べる(全てのメモのカードの削除と同じく、メモそのものへの操作は右上に置く)", async () => {
  await shown("本文");
  const card = page.getByRole("article").element().getBoundingClientRect();
  const body = page.getByRole("textbox").element().getBoundingClientRect();
  const restore = restoreButton.element().getBoundingClientRect();
  const deleteForever = page
    .getByRole("button", { name: /^「.*」を完全削除$/ })
    .element()
    .getBoundingClientRect();
  // 本文と同じ行の上の端にそろえ、本文の右に「復元」「完全削除」の順
  expect(restore.top).toBeCloseTo(body.top, 0);
  expect(deleteForever.top).toBeCloseTo(body.top, 0);
  expect(restore.left).toBeGreaterThanOrEqual(body.right);
  expect(deleteForever.left).toBeGreaterThan(restore.right);
  // 右の端は、枠の線(1px)と内側の余白の分だけ内側(全てのメモのカードの削除と同じ)
  expect(card.right - deleteForever.right).toBeCloseTo(1 + spacing("card"), 0);
});

it("指で触る端末(スマホ)では、「復元」「完全削除」を、指で押す大きさにして間を空けずに並べ、カードの枠から、内側の余白の分だけ離す。互いにも、本文の欄にも掛からない", async () => {
  await emulateTouchScreen();
  await shown("本文");
  const [restore, remove] = [restoreButton, deleteButton].map((b) => pressArea(b.element()));
  for (const area of [restore, remove])
    expect(area).toMatchObject({ width: touchSize(), height: touchSize() });
  expect(remove.left).toBe(restore.right);
  const card = page.getByRole("article").element().getBoundingClientRect();
  expect(card.right - remove.right).toBeCloseTo(1 + spacing("card"), 0);
  expect(overlaps(restore, body.element().getBoundingClientRect())).toBe(false);
});

it("マウスが主の端末(PC)では、「復元」と「完全削除」の間を詰めておく(4px)", async () => {
  await shown("本文");
  const [restore, remove] = [restoreButton, deleteButton].map((b) =>
    b.element().getBoundingClientRect(),
  );
  expect(remove.left - restore.right).toBeCloseTo(4, 0);
});

it("「完全削除」だけを赤にする(取り消せないため)", async () => {
  await shown("本文");
  expect(await isErrorColor(deleteButton.element())).toBe(true);
  expect(await isErrorColor(restoreButton.element())).toBe(false);
});

it("復元・完全削除の読み上げの名前に、どのメモかを入れ(名前の付け方は memo-name のテスト)、吹き出しは操作の名前だけ", async () => {
  await shown("買い物\n牛乳");
  const restore = page.getByRole("button", { name: "「買い物」を復元" });
  const remove = page.getByRole("button", { name: "「買い物」を完全削除" });
  await expect.element(restore).toBeInTheDocument();
  await expect.element(remove).toBeInTheDocument();
  expect(await tooltipText(restore)).toBe("復元");
  expect(await tooltipText(remove)).toBe("完全削除");
});

it("画像だけのメモは、読み上げの名前でも空とは呼ばない(要らないメモだと思って消さないように)", async () => {
  await shown("", [memoImage("i1")]);
  for (const action of ["復元", "完全削除"])
    await expect
      .element(page.getByRole("button", { name: `画像だけのメモを${action}`, exact: true }))
      .toBeInTheDocument();
});

it("「復元」を押したら、ゴミ箱から戻す", async () => {
  await shown("本文");
  await userEvent.click(restoreButton);
  expect(memos.restore).toHaveBeenCalledExactlyOnceWith(ID);
});

it("「復元」を押したら、どのメモをどこへ戻したかを、読み上げと画面の両方に伝える(カードが消えるだけでは分からないため)。続けて押しても、また伝える", async () => {
  await shown("買い物\n牛乳");
  await render(Announcer);
  const done = "「買い物」を「全てのメモ」に戻しました。";
  await expectAnnounced(done, () => userEvent.click(restoreButton));
  await expectAnnounced(done, () => userEvent.click(restoreButton));
  expect(isVisuallyHidden(page.getByRole("status").element())).toBe(false);
});

it.each([
  ["画像だけのメモも、そう呼んで", "", [memoImage("i1")], "画像だけのメモ"],
  [
    "長い名前は短く切って(ゴミ箱に入れた知らせと同じ長さ)、",
    "あ".repeat(MEMO_NAME_LENGTH + 1),
    [],
    `「${"あ".repeat(MEMO_NAME_LENGTH)}…」`,
  ],
])("%s戻したと伝える", async (_, text, images, name) => {
  await shown(text, images);
  await render(Announcer);
  await expectAnnounced(`${name}を「全てのメモ」に戻しました。`, () =>
    userEvent.click(page.getByRole("button", { name: /を復元$/ })),
  );
});

// 確かめの画面の動き(「キャンセル」を選んだ状態で開く・Esc で閉じる等)は、ConfirmDialog のテストで確かめている
describe("完全に削除の確かめ", () => {
  const dialog = page.getByRole("dialog", { name: "「本文」を完全に削除します。復元できません。" });

  it("「完全削除」を押したら、確かめる画面を出すだけで、まだ消さない", async () => {
    await shown("本文");
    await expect.element(dialog).not.toBeInTheDocument();
    await userEvent.click(deleteButton);
    await expect.element(dialog).toBeVisible();
    expect(memos.deleteForever).not.toHaveBeenCalled();
  });

  it.each([
    ["画像があれば、その枚数も", "買い物", 2, "「買い物」を完全に削除します。添付した画像2枚も"],
    [
      "画像だけのメモでも、そう呼んで枚数を",
      "",
      1,
      "画像だけのメモを完全に削除します。添付した画像1枚も",
    ],
  ])(
    "%s伝え、戻せないことと、いつ消えるかも伝える(サーバからは、すぐには消えないため)",
    async (_, text, count, start) => {
      await shown(
        text,
        Array.from({ length: count }, (_, i) => memoImage(`i${i}`)),
      );
      await userEvent.click(page.getByRole("button", { name: /を完全削除$/ }));
      await expect
        .element(
          page.getByRole("dialog", { name: `${start}復元できません。画像は約1週間後に消えます。` }),
        )
        .toBeVisible();
    },
  );

  it("メモの名前は、ボタンの名前より長く入れ(初めの同じメモを見分けられるように)、それより長ければ切る", async () => {
    const line = "あ".repeat(LONG_MEMO_NAME_LENGTH);
    await shown(`${line}い`);
    await userEvent.click(deleteButton);
    await expect
      .element(
        page.getByRole("dialog", { name: `「${line}…」を完全に削除します。復元できません。` }),
      )
      .toBeVisible();
  });

  it("確かめたら、このメモを完全に削除する", async () => {
    await shown("本文");
    await userEvent.click(deleteButton);
    await userEvent.click(dialog.getByRole("button", { name: "完全に削除" }));
    expect(memos.deleteForever).toHaveBeenCalledExactlyOnceWith(ID);
  });

  it("確かめて消したら、読み上げだけに伝える(見て分かるため)。続けて消しても、また伝える", async () => {
    await shown("本文");
    await render(Announcer);
    const confirmed = async () => {
      await userEvent.click(deleteButton);
      await userEvent.click(dialog.getByRole("button", { name: "完全に削除" }));
    };
    await expectAnnounced("完全に削除しました。", confirmed);
    await expectAnnounced("完全に削除しました。", confirmed);
    expect(isVisuallyHidden(page.getByRole("status").element())).toBe(true);
  });
});

it("画像があれば、添付した画像を、このメモの画像として読んで出す(出し方は CardThumbnails のテスト)。大きく見るボタンの名前に、どのメモかを入れる", async () => {
  await shown("本文", [memoImage("i1"), memoImage("i2")]);
  await expect
    .poll(() => page.getByRole("list", { name: "添付した画像" }).getByRole("listitem").all())
    .toHaveLength(2);
  await expect
    .element(page.getByRole("button", { name: "「本文」の画像1を拡大表示" }))
    .toBeInTheDocument();
  await expect.poll(() => loadImage).toHaveBeenCalledWith(ID, "i1", "thumb");
});

it("本文を選んでも、画像を付けることも外すこともできない(ゴミ箱の中は読むだけ。直すときは、戻してから直す)", async () => {
  await shown("本文", [memoImage("i1")]);
  await userEvent.click(body);
  await expect.element(page.getByRole("button", { name: "画像1を削除" })).not.toBeInTheDocument();
  await expect.element(page.getByRole("button", { name: "画像を添付" })).not.toBeInTheDocument();
});

// たたむ・出すの細かい所は、CardBody のテストで確かめている
it("長い本文はたたみ、本文を選んでも全文を出さない(読むだけの欄として渡している)", async () => {
  await shown(lines(11));
  // どのメモかも渡している
  await expect.element(showAll).toHaveAccessibleName("「1行目」を全て表示");
  await userEvent.click(body);
  await expect.element(showAll).toBeInTheDocument();
});

it("送れるのを待っているメモには、本文・ボタンの絵に重ならないように印を付ける(1行のメモでも)", async () => {
  vi.mocked(syncStatus.isWaiting).mockImplementation((id) => id === ID);
  onTestFinished(() => {
    vi.mocked(syncStatus.isWaiting).mockReset();
  });
  await shown("本文");
  const mark = page.getByRole("img", { name: "未送信" });
  await expect.element(mark).toBeVisible();
  // 丸い札(印の外側)の大きさで比べる
  const badge = mark.element().parentElement!.getBoundingClientRect();
  for (const element of [
    page.getByRole("textbox").element(),
    page
      .getByRole("button", { name: /^「.*」を復元$/ })
      .element()
      .querySelector("svg")!,
    page
      .getByRole("button", { name: /^「.*」を完全削除$/ })
      .element()
      .querySelector("svg")!,
  ])
    expect(overlaps(badge, element.getBoundingClientRect())).toBe(false);
});

it("印は、後から重ねて出す物(画面の下の知らせと同じ、重ねる順を決めていない固定の物)より手前に出ない", async () => {
  vi.mocked(syncStatus.isWaiting).mockImplementation((id) => id === ID);
  onTestFinished(() => {
    vi.mocked(syncStatus.isWaiting).mockReset();
  });
  await shown("本文");
  const mark = page.getByRole("img", { name: "未送信" }).element().getBoundingClientRect();
  const cover = document.body.appendChild(document.createElement("div"));
  onTestFinished(() => cover.remove());
  Object.assign(cover.style, {
    position: "fixed",
    left: `${mark.left}px`,
    top: `${mark.top}px`,
    width: `${mark.width}px`,
    height: `${mark.height}px`,
  });
  expect(document.elementFromPoint(mark.left + 2, mark.top + 2)).toBe(cover);
});
