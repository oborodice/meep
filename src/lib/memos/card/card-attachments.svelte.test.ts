import { expect, it, vi } from "vitest";
import { MAX_IMAGES } from "#shared/image";
import { resized } from "../../../test/images";
import { closeCardAttachments, isCardSelected, openCardAttachments } from "./card-attachments";

vi.mock("../../images/resize", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../images/resize")>()),
  resizeImage: vi.fn(async () => resized("a")),
}));

const tell = vi.fn<(message: string) => void>();
// カード1つ。テストごとに、違うメモの ID を使う(メモごとに覚えたままのため)
function card(memoId: string, selected = false) {
  const isSelected = () => selected;
  return {
    attachments: openCardAttachments(memoId, () => 0, isSelected),
    close: () => closeCardAttachments(memoId, isSelected, tell),
  };
}

it("同じメモのカードなら、消えた後に出たものも、同じものを使う。ほかのメモとは分ける", () => {
  const before = card("a");
  before.close();
  const after = card("a");
  expect(after.attachments).toBe(before.attachments);
  expect(card("b").attachments).not.toBe(before.attachments);
});

it("上限の枚数を、そのメモに付いている枚数と合わせて数える", () => {
  const attached = vi.fn(() => MAX_IMAGES);
  const { canPick } = openCardAttachments("counted", attached, () => false);
  expect(canPick).toBe(false);
  expect(attached).toHaveBeenCalledWith("counted");
});

it("出ているカードがなくなったら、知らせを、渡された伝え方に替える。また出たら戻す", () => {
  const before = card("c");
  before.close();
  before.attachments.leftOut(1);
  expect(tell).toHaveBeenCalledOnce();
  expect(card("c").attachments.onScreen).toBe(true);
});

it("新しいカードが先に出てから前のカードが消えても、出ているカードがあるとみなす", () => {
  const before = card("d");
  const after = card("d");
  before.close();
  expect(after.attachments.onScreen).toBe(true);
  after.close();
  expect(after.attachments.onScreen).toBe(false);
});

it("新しいカードが出たら、前のカードで見せた知らせは忘れる(前のカードが、まだ消えていなくても)", () => {
  const { attachments } = card("f");
  attachments.leftOut(1);
  expect(attachments.errors).toHaveLength(1);
  card("f");
  expect(attachments.errors).toEqual([]);
});

it("縮めている途中に新しいカードが出たら、その間に出した知らせは残す(続けて来る画像と、同じ1回の分のため)", async () => {
  const { attachments } = card("g");
  // 選んですぐ(add の中で、前の知らせを消した後)に、上限を超えた分を伝えたことにする
  const added = attachments.add([new File([], "a.png")]);
  attachments.leftOut(1);
  card("g");
  expect(attachments.errors).toHaveLength(1);
  await added;
});

it("選んでいるかは、出ているカードだけで答える", () => {
  expect(isCardSelected("e")).toBe(false);
  const before = card("e", true);
  expect(isCardSelected("e")).toBe(true);
  before.close();
  expect(isCardSelected("e")).toBe(false);
  card("e", false);
  expect(isCardSelected("e")).toBe(false);
  card("e", true);
  expect(isCardSelected("e")).toBe(true);
});
