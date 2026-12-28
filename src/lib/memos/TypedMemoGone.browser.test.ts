import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import type { Memo } from "#shared/memo";
import { memo } from "#shared/test/memo";
import { fakeMemos, resetMemos } from "../../test/fake-memos.svelte";
import { noticeBox } from "../../test/notice";
import { pressArea } from "../../test/press-area";
import { setBrowserTextSize } from "../../test/text-size";
import { emulateTouchScreen, touchSize } from "../../test/touch";
import { tooltipText } from "../../test/tooltip";
import { animationsDone, quietPeriod } from "../../test/wait";
import MemoList from "./MemoList.svelte";
import TypedMemoGone from "./TypedMemoGone.svelte";

// 一覧は本物を組み込む(書き換える前に呼ばれることも確かめる)。メモの状態と、今の画面は置き換える。
// vi.mock はファイルの頭に移されて先に動くため、中で読み込む
vi.mock("./memos.svelte", async () => ({
  memos: (await import("../../test/fake-memos.svelte")).fakeMemos,
}));
vi.mock("../nav/route.svelte", async () => ({
  route: (await import("../../test/fake-route.svelte")).fakeRoute,
}));

const A = memo("a", "メモA");
const B = memo("b", "メモB");
const cards = page.getByRole("textbox", { name: "メモ", exact: true });
const closeButton = page.getByRole("button", { name: "閉じる" });

// 知らせと、メモを2つ並べた一覧を出し、並べ直すものを返す
async function show(props: { actionsCovered?: boolean } = {}) {
  fakeMemos.list = [A, B];
  const { rerender } = await render(MemoList, { list: [A, B], empty: "" });
  await render(TypedMemoGone, props);
  return (list: Memo[]) => rerender({ list });
}

beforeEach(() => {
  resetMemos();
});

it.each<[string, () => void, string]>([
  [
    "ゴミ箱に入れられた",
    () => Object.assign(fakeMemos, { list: [B], trashed: [{ ...A, trashedAt: 1 }] }),
    "入力していたメモが、ほかの端末かタブでゴミ箱に移動されました。",
  ],
  [
    "完全に削除された",
    () => Object.assign(fakeMemos, { list: [B] }),
    "入力していたメモが、ほかの端末かタブで完全に削除されました。",
  ],
  [
    "(ここで削除した別のメモの「元に戻す」が出ている間に)完全に削除された",
    () => Object.assign(fakeMemos, { list: [B], justTrashed: "z" }),
    "入力していたメモが、ほかの端末かタブで完全に削除されました。",
  ],
  [
    "見ているカテゴリから移された",
    () => {},
    "入力していたメモが、ほかの端末かタブで別のカテゴリか未分類に移動されました。",
  ],
])(
  "本文を選んでいるメモが、ほかの端末・タブで%sら、そう知らせる。「閉じる」は選ばない(打ち続けたキーで押さないように)",
  async (_, change, text) => {
    const list = await show();
    await cards.nth(0).click();
    change();
    await list([B]);
    await expect.element(page.getByRole("alert").getByText(text)).toBeVisible();
    await quietPeriod();
    await expect.element(closeButton).not.toHaveFocus();
    await userEvent.keyboard("abc {Enter}");
    await expect.element(closeButton).toBeVisible();
  },
);

it.each<[string, () => Promise<unknown>, Memo[]]>([
  ["本文を選んでいるメモが残る", () => cards.nth(1).click(), [B]],
  [
    "カードのボタンを選んでいる",
    async () => page.getByRole("button", { name: "「メモA」を削除" }).element().focus(),
    [B],
  ],
  [
    "ここで削除した",
    async () => {
      await cards.nth(0).click();
      fakeMemos.justTrashed = "a";
    },
    [B],
  ],
  [
    "書く欄(カードでない入力欄)を選んでいる",
    async () => {
      const composer = document.body.appendChild(document.createElement("textarea"));
      onTestFinished(() => composer.remove());
      composer.focus();
    },
    [B],
  ],
])("%sなら、知らせない", async (_, select, rest) => {
  const list = await show();
  await select();
  await list(rest);
  await expect.poll(() => cards.elements().length).toBe(1);
  await quietPeriod();
  await expect.element(closeButton).not.toBeInTheDocument();
});

it("画面を移って、前の画面で選んでいたメモのない一覧が新しくできても、知らせない(ほかで消されたのではないため)", async () => {
  await show();
  await cards.nth(0).click();
  await render(MemoList, { list: [B], empty: "" });
  await quietPeriod();
  await expect.element(closeButton).not.toBeInTheDocument();
});

it("「閉じる」は文字を出さずにアイコンで出し、マウスを重ねたら名前を出す(絵だけでは、カードの「×」(削除)と紛れるため)", async () => {
  const list = await show();
  await cards.nth(0).click();
  await list([B]);
  await expect.element(closeButton).toHaveTextContent("");
  expect(await tooltipText(closeButton)).toBe("閉じる");
});

it("「閉じる」は、指で触る端末(スマホ)では、指で押す大きさにする", async () => {
  await emulateTouchScreen();
  const list = await show();
  await cards.nth(0).click();
  await list([B]);
  await expect.element(closeButton).toBeVisible();
  await animationsDone(document.body);
  const { width, height } = pressArea(closeButton.element());
  expect([width, height]).toEqual([touchSize(), touchSize()]);
});

it("続けて同じことが起きたら、新しい知らせとして出し直す(読み上げるように)", async () => {
  const list = await show();
  await cards.nth(0).click();
  fakeMemos.list = [];
  await list([B]);
  const first = closeButton.element();
  await cards.click();
  await list([]);
  await expect.poll(() => first.isConnected).toBe(false);
  await expect.element(closeButton).toBeVisible();
});

// 選べる見出し。選ぶと画面が動くほど下に置く
function headingFarBelow(): HTMLElement {
  const heading = document.body.appendChild(document.createElement("h1"));
  heading.textContent = "全てのメモ";
  heading.tabIndex = -1;
  heading.style.marginTop = "3000px";
  onTestFinished(() => heading.remove());
  return heading;
}

it("「閉じる」をキーで押したら、画面の見出しを選び(押したボタンは消えるため)、一覧は動かさない", async () => {
  const list = await show();
  const heading = headingFarBelow();
  await cards.nth(0).click();
  await list([B]);
  closeButton.element().focus();
  await userEvent.keyboard("{Enter}");
  await expect.element(closeButton).not.toBeInTheDocument();
  expect(document.activeElement).toBe(heading);
  expect(scrollY).toBe(0);
});

it("ほかのメモの本文を選んでから「閉じる」をマウスで押しても、その本文から離れない(続けて打てるように)", async () => {
  const list = await show();
  headingFarBelow();
  await cards.nth(0).click();
  await list([B]);
  await cards.click();
  await userEvent.click(closeButton);
  await expect.element(closeButton).not.toBeInTheDocument();
  await expect.element(cards).toHaveFocus();
});

it("サイドバーの裏に隠れている間は、「閉じる」を Tab で選べなくする", async () => {
  const list = await show({ actionsCovered: true });
  await cards.nth(0).click();
  await list([B]);
  await expect.element(closeButton).toHaveAttribute("tabindex", "-1");
});

it("文字を2倍にしたスマホでは、「閉じる」を文言の下に回す(文言が1行に1、2文字ずつにならないように)", async () => {
  await emulateTouchScreen();
  await setBrowserTextSize(32);
  const list = await show();
  await cards.nth(0).click();
  await list([B]);
  const box = noticeBox(closeButton.element());
  // 知らせの幅は、幅 400px のスマホでの、最も広い幅
  box.style.width = "304px";
  await animationsDone(box);
  expect(closeButton.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
    box.firstElementChild!.getBoundingClientRect().bottom,
  );
});
