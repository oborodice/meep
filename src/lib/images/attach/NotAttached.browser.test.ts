import { expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { openDialog } from "../../../test/open-dialog";
import { quietPeriod } from "../../../test/wait";
import NotAttached, { tellNotAttached } from "./NotAttached.svelte";

const notice = page.getByRole("alert");
const closeButton = page.getByRole("button", { name: "閉じる" });

it("どれに付けられなかったかと理由を、1つのメモの分だけ出す。続けて来たら、同じメモの分はほかにもあると、ほかのメモの分はほかのメモにもあるとだけ足す", async () => {
  await render(NotAttached);
  await expect.element(notice).toBeEmptyDOMElement();
  const [tellA, tellB] = [tellNotAttached("a", "「旅行」"), tellNotAttached("b", "「買い物」")];
  tellA("a: 理由。");
  await expect
    .element(notice)
    .toHaveTextContent("「旅行」に添付できなかった画像があります。a: 理由。");
  tellB("b: 理由。");
  await expect
    .element(notice)
    .toHaveTextContent(
      "「旅行」に添付できなかった画像があります。a: 理由。 ほかのメモにも、添付できなかった画像があります。",
    );
  tellA("c: 理由。");
  tellA("d: 理由。");
  await expect
    .element(notice)
    .toHaveTextContent(
      "「旅行」に添付できなかった画像があります。a: 理由。 ほかにもあります。 ほかのメモにも、添付できなかった画像があります。",
    );
});

it("同じメモの分は、カードが消えるたびに伝え方を作り直しても、1つにまとめる", async () => {
  await render(NotAttached);
  tellNotAttached("a", "「旅行」")("a: 理由。");
  tellNotAttached("a", "「旅行」")("b: 理由。");
  await expect
    .element(notice)
    .toHaveTextContent("「旅行」に添付できなかった画像があります。a: 理由。 ほかにもあります。");
});

it("名前が同じでも、違うメモの分は分ける(画像だけのメモ等は、どれも同じ名前のため)", async () => {
  await render(NotAttached);
  const [tellA, tellB] = ["a", "b"].map((id) => tellNotAttached(id, "空のメモ"));
  tellA("a。");
  tellB("b。");
  tellB("c。");
  await expect
    .element(notice)
    .toHaveTextContent(
      "空のメモに添付できなかった画像があります。a。 ほかのメモにも、添付できなかった画像があります。",
    );
  await userEvent.click(closeButton);
  await expect
    .element(notice)
    .toHaveTextContent("空のメモに添付できなかった画像があります。b。 ほかにもあります。");
});

it.each([
  ["同じメモの分", "a", "ほかにもあります。"],
  ["ほかのメモの分", "b", "ほかのメモにも、"],
])(
  "「閉じる」を選んでいる間に%sが続けて来ても、選んだままにする(出し直さない)",
  async (_, key, added) => {
    await render(NotAttached);
    tellNotAttached("a", "「旅行」")("a: 理由。");
    await expect.element(closeButton).toBeVisible();
    closeButton.element().focus();
    tellNotAttached(key, "「旅行」")("b: 理由。");
    await expect.element(notice).toMatchTextContent(added);
    await expect.element(closeButton).toHaveFocus();
  },
);

it.each([
  ["同じメモの分", () => tellNotAttached("1", "「メモ1」")("理由。")],
  ["ほかのメモの分", () => tellNotAttached("new", "「買い物」")("理由。")],
])(
  "モーダルの dialog が開いている間に来た%sは、閉じたときに文だけを入れ直して読ませ、「閉じる」は選んだままにする(後ろの知らせは、読み上げに出ないため)",
  async (_, tell) => {
    await render(NotAttached);
    tellNotAttached("1", "「メモ1」")("理由。");
    await expect.element(closeButton).toBeVisible();
    const button = closeButton.element() as HTMLElement;
    const dialog = openDialog();
    dialog.close();
    button.focus();
    dialog.showModal();
    const read = notice.element().textContent;
    tell();
    await expect.poll(() => notice.element().textContent).not.toBe(read);
    const behind = notice.element().textContent;
    const line = page.getByText(/^「メモ1」に/);
    const before = line.element();
    dialog.close();
    await expect.poll(() => before.isConnected).toBe(false);
    await expect.element(line).toBeVisible();
    expect(notice.element().textContent).toBe(behind);
    expect(closeButton.element()).toBe(button);
    await expect.element(closeButton).toHaveFocus();
  },
);

it("囲みごと止まっている間(サインイン画面に切り替わった)に来た分は、また使えるようになったときに文を入れ直して読ませる", async () => {
  const { container } = await render(NotAttached);
  container.inert = true;
  tellNotAttached("1", "「メモ1」")("理由。");
  const line = () => container.querySelector("[role=alert] span span");
  await expect.poll(line).not.toBeNull();
  const before = line();
  container.inert = false;
  await expect.poll(line).not.toBe(before);
  expect(line()).toMatchTextContent("「メモ1」に");
});

it("モーダルの dialog が開いている間に、待つメモが増えても、文が同じなら、閉じたときに入れ直さない(2度読まないように)", async () => {
  await render(NotAttached);
  for (const n of [1, 2]) tellNotAttached(`${n}`, `「メモ${n}」`)("理由。");
  const line = page.getByText(/^「メモ1」に/);
  await expect.element(line).toBeVisible();
  const before = line.element();
  const dialog = openDialog();
  tellNotAttached("3", "「メモ3」")("理由。");
  await quietPeriod();
  dialog.close();
  await quietPeriod();
  expect(line.element()).toBe(before);
});

it("閉じたら消し、その後に分かった分だけを、また出す", async () => {
  await render(NotAttached);
  const tell = tellNotAttached("a", "「旅行」");
  tell("a: 理由。");
  await userEvent.click(closeButton);
  await expect.element(notice).toBeEmptyDOMElement();
  tell("b: 理由。");
  await expect
    .element(notice)
    .toHaveTextContent("「旅行」に添付できなかった画像があります。b: 理由。");
});

it("閉じたら、名前を出していなかったほかのメモの分を、来た順に1つずつ出す(どのメモか分からないまま消さないように)", async () => {
  await render(NotAttached);
  for (const n of [1, 2, 3]) tellNotAttached(`${n}`, `「メモ${n}」`)("理由。");
  const others = "ほかのメモにも、添付できなかった画像があります。";
  await expect.element(notice).toMatchTextContent("「メモ1」");
  const region = notice.element();
  await userEvent.click(closeButton);
  await expect
    .element(notice)
    .toHaveTextContent(`「メモ2」に添付できなかった画像があります。理由。 ${others}`);
  await userEvent.click(closeButton);
  await expect
    .element(notice)
    .toHaveTextContent("「メモ3」に添付できなかった画像があります。理由。");
  // 読み上げの囲みは置いたまま、中だけを替える(囲みごと替えると、読まれないことがあるため。LiveRegion.svelte)
  expect(notice.element()).toBe(region);
  await userEvent.click(closeButton);
  await expect.element(notice).toBeEmptyDOMElement();
});

it("続けて出した分は、メモの名前が同じでも、前とは別のボタンにする(2度押しの2度目で、見ないまま閉じないように。stray-press.ts)", async () => {
  await render(NotAttached);
  tellNotAttached("a", "空のメモ")("a: 理由。");
  tellNotAttached("b", "空のメモ")("b: 理由。");
  await expect.element(closeButton).toBeVisible();
  const first = closeButton.element();
  await userEvent.click(closeButton);
  await expect.element(notice).toMatchTextContent("b: 理由。");
  expect(closeButton.element()).not.toBe(first);
});

it("サイドバーの裏に隠れている間は、「閉じる」を Tab で選べなくする", async () => {
  await render(NotAttached, { actionsCovered: true });
  tellNotAttached("a", "「旅行」")("理由。");
  await expect.element(closeButton).toHaveAttribute("tabindex", "-1");
});

it("知らせの置き場所ごと消えたら(サインアウト等)、忘れる", async () => {
  const { unmount } = await render(NotAttached);
  tellNotAttached("a", "「旅行」")("理由。");
  await expect.element(closeButton).toBeVisible();
  unmount();
  await render(NotAttached);
  await expect.element(notice).toBeEmptyDOMElement();
});
