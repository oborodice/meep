import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import type { MemoImage } from "#shared/image";
import { memoImage } from "#shared/test/memo";
import { loadImage } from "../../images/load";
import { viewer } from "../../images/viewer/viewer.svelte";
import CardThumbnails, { THUMBNAIL_SLOTS } from "./CardThumbnails.svelte";
import { webp } from "../../../test/images";
import { contrastOver, contrastWithBackground } from "../../../test/color";
import { focusedOutsideInput } from "../../../test/outside-input";

// 画像の読み方は差し替える(1枚の読み方・出し方は、CardThumbnail のテストで確かめている)
vi.mock("../../images/load", () => ({ loadImage: vi.fn() }));

function images(count: number): MemoImage[] {
  return Array.from({ length: count }, (_, i) => memoImage(`i${i}`));
}

// 要素が、outer の中で、どれだけの濃さで見えるか(outer までの親の濃さを掛け合わせる。どの親で薄くしているかに頼らない)
function opacityWithin(element: Element, outer: Element): number {
  let opacity = 1;
  for (let at: Element | null = element; at && at !== outer; at = at.parentElement) {
    opacity *= Number(getComputedStyle(at).opacity);
  }
  return opacity;
}

// どのメモの画像か(memoName)。大きく見るボタンの名前に入れる
const NAME = "「買い物」";
const MEMO_ID = "m";

// 読んだ画像(付いているメモ/画像の ID)。読み始める順は、枠が見えたと知らせる順で、決まっていないため並べ替える
function readImages(): string[] {
  return vi
    .mocked(loadImage)
    .mock.calls.map(([memoId, id]) => `${memoId}/${id}`)
    .sort();
}

function readable(list: readonly MemoImage[]): string[] {
  return list.map(({ id }) => `${MEMO_ID}/${id}`);
}

// 大きく見る画面に渡す並び
function viewerItems(list: readonly MemoImage[]) {
  return list.map(({ id }) => ({ memoId: MEMO_ID, id }));
}

const list = page.getByRole("list", { name: "添付した画像" });
const thumbnails = list.getByRole("img");

beforeEach(() => {
  vi.mocked(loadImage).mockReset();
  vi.mocked(loadImage).mockImplementation(async () => webp());
});

afterEach(() => {
  viewer.close();
});

it("画像がなければ、何も出さない", async () => {
  await render(CardThumbnails, { memoId: MEMO_ID, name: NAME, images: [] });
  await expect.element(list).not.toBeInTheDocument();
});

it(`${THUMBNAIL_SLOTS}枚までは、付けた順に全部出す`, async () => {
  await render(CardThumbnails, { memoId: MEMO_ID, name: NAME, images: images(THUMBNAIL_SLOTS) });
  await expect.poll(() => thumbnails.all()).toHaveLength(THUMBNAIL_SLOTS);
  await expect.element(thumbnails.nth(0)).toHaveAccessibleName("画像1");
  await expect
    .element(thumbnails.nth(THUMBNAIL_SLOTS - 1))
    .toHaveAccessibleName(`画像${THUMBNAIL_SLOTS}`);
  // どの種類を読むかは、CardThumbnail のテスト
  expect(readImages()).toEqual(readable(images(THUMBNAIL_SLOTS)));
  await expect.element(list.getByText(/^\+/)).not.toBeInTheDocument();
});

it(`${THUMBNAIL_SLOTS + 1}枚からは、${THUMBNAIL_SLOTS - 1}枚と、残りの枚数(+N)を出す。「+N」の枠の画像は後ろに薄く出し、その先は読まない`, async () => {
  await render(CardThumbnails, {
    memoId: MEMO_ID,
    name: NAME,
    images: images(THUMBNAIL_SLOTS + 1),
  });
  await expect.poll(() => thumbnails.all()).toHaveLength(THUMBNAIL_SLOTS - 1);
  const more = list.getByRole("listitem").filter({ hasText: "+2" });
  await expect.element(more).toBeInTheDocument();
  // 薄く出す画像は、名前を付けない(読み上げでは「+N」のボタンが伝える)
  await expect.poll(() => more.element().querySelector("img")).not.toBeNull();
  const faded = more.element().querySelector("img")!;
  expect(faded.alt).toBe("");
  expect(opacityWithin(faded, more.element())).toBeLessThan(1);
  expect(readImages()).toEqual(readable(images(THUMBNAIL_SLOTS)));
});

it("大きく見るボタンの名前に、どのメモの何枚目かを入れる(どのカードにもあるため)", async () => {
  await render(CardThumbnails, { memoId: MEMO_ID, name: NAME, images: images(2) });
  await expect
    .element(list.getByRole("button").nth(1))
    .toHaveAccessibleName("「買い物」の画像2を拡大表示");
});

it("「+N」のボタンは、名前を見えている「+N」で始め、残りの枚数とどのメモかも伝え、Tab で選んだときの線を枠で切らない", async () => {
  await render(CardThumbnails, {
    memoId: MEMO_ID,
    name: NAME,
    images: images(THUMBNAIL_SLOTS + 1),
  });
  const button = list.getByRole("button", { name: /^\+2枚 / });
  await expect.element(button).toHaveTextContent("+2");
  await expect
    .element(button)
    .toHaveAccessibleName(`+2枚 「買い物」の画像${THUMBNAIL_SLOTS}から拡大表示`);
  // ボタンから一覧までの間に、はみ出した所を切り取る囲みがない
  for (let el = button.element().parentElement; el && el !== list.element(); el = el.parentElement)
    expect(getComputedStyle(el).overflow).toBe("visible");
});

// 後ろの画像の色は分からないため、一番読みにくい画像(明るいテーマでは黒、暗いテーマでは白)の色で測る
it.each([
  ["light", "black"],
  ["dark", "white"],
])(
  "「+N」の文字は、後ろの画像が一番読みにくい色でも、比が4.5以上(%s のテーマで、%s の画像)",
  async (theme, image) => {
    // テーマは、テストの終わりに browser-setup.ts が戻す
    document.documentElement.dataset.theme = theme;
    await render(CardThumbnails, {
      memoId: MEMO_ID,
      name: NAME,
      images: images(THUMBNAIL_SLOTS + 1),
    });
    const more = list.getByRole("listitem").filter({ hasText: "+2" });
    await expect.poll(() => more.element().querySelector("img")).not.toBeNull();
    const faded = more.element().querySelector("img")!;
    const opacity = opacityWithin(faded, more.element());
    const text = more.getByText("+2").element();
    const frame = more.element().firstElementChild!;
    expect(
      // 枠の背景(bg-base-200。透けない)の上に、薄くした画像を重ねる
      contrastOver(getComputedStyle(text).color, [
        getComputedStyle(frame).backgroundColor,
        `color-mix(in srgb, ${image} ${opacity * 100}%, transparent)`,
      ]),
    ).toBeGreaterThanOrEqual(4.5);
  },
);

it.each(["light", "dark"])(
  "読めなかった画像の印は、枠の背景にまぎれない(比が3以上。%s のテーマ)",
  async (theme) => {
    // テーマは、テストの終わりに browser-setup.ts が戻す
    document.documentElement.dataset.theme = theme;
    vi.mocked(loadImage).mockResolvedValue(undefined);
    await render(CardThumbnails, { memoId: MEMO_ID, name: NAME, images: images(1) });
    const lost = list.getByRole("img", { name: "画像1を読み込めませんでした" });
    await expect.element(lost).toBeInTheDocument();
    expect(
      await contrastWithBackground(lost.element().querySelector("svg")!),
    ).toBeGreaterThanOrEqual(3);
  },
);

it("読み終えるまでは、空の枠を出す", async () => {
  vi.mocked(loadImage).mockImplementation(() => new Promise(() => {}));
  await render(CardThumbnails, { memoId: MEMO_ID, name: NAME, images: images(2) });
  await expect.poll(() => loadImage).toHaveBeenCalledTimes(2);
  expect(list.getByRole("listitem").all()).toHaveLength(2);
  expect(thumbnails.all()).toHaveLength(0);
});

it("添付した画像が変わったら(ほかの端末で外した・付けた)、残った画像はそのまま出し、新しい画像だけを読む。外した画像の URL は片付ける", async () => {
  // 画像ごとに別の Blob を返し、URL を作ったときに渡された Blob から、どの画像の URL かを引く(読み終える順は決まっていない)
  const blobs = new Map<string, Blob>();
  vi.mocked(loadImage).mockImplementation(async (_memoId, id) => {
    const blob = webp();
    blobs.set(id, blob);
    return blob;
  });
  const createObjectURL = vi.spyOn(URL, "createObjectURL");
  const revoked = vi.spyOn(URL, "revokeObjectURL");
  const urlOf = (id: string) =>
    createObjectURL.mock.results[
      createObjectURL.mock.calls.findIndex(([blob]) => blob === blobs.get(id))
    ].value;
  const [a, b, c] = images(3);
  const { rerender } = await render(CardThumbnails, {
    memoId: MEMO_ID,
    name: NAME,
    images: [a, b],
  });
  await expect.poll(() => thumbnails.all()).toHaveLength(2);

  // 1枚目を外し、新しい画像を後ろに付ける
  await rerender({ images: [b, c] });
  await expect.poll(() => loadImage).toHaveBeenCalledTimes(3);
  expect(loadImage).toHaveBeenLastCalledWith(MEMO_ID, c.id, expect.anything());
  await expect.element(thumbnails.nth(1)).toBeInTheDocument();
  await expect.element(thumbnails.nth(0)).toHaveAttribute("src", urlOf(b.id));
  await expect.element(thumbnails.nth(0)).toHaveAccessibleName("画像1");
  await expect.element(thumbnails.nth(1)).toHaveAttribute("src", urlOf(c.id));
  expect(revoked).toHaveBeenCalledExactlyOnceWith(urlOf(a.id));
});

describe("外せるとき(カードを選んでいる間)", () => {
  it("全部の画像を並べ(「+N」にまとめない)、1枚ずつ「×」を出す", async () => {
    await render(CardThumbnails, {
      memoId: MEMO_ID,
      name: NAME,
      images: images(THUMBNAIL_SLOTS + 2),
      onremove: vi.fn(),
    });
    await expect.poll(() => thumbnails.all()).toHaveLength(THUMBNAIL_SLOTS + 2);
    await expect.element(list.getByText(/^\+/)).not.toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: `画像${THUMBNAIL_SLOTS + 2}を削除` }))
      .toBeInTheDocument();
  });

  it("「×」を押すと、その画像の ID を渡す", async () => {
    const onremove = vi.fn();
    await render(CardThumbnails, { memoId: MEMO_ID, name: NAME, images: images(3), onremove });
    await userEvent.click(page.getByRole("button", { name: "画像2を削除" }));
    expect(onremove).toHaveBeenCalledExactlyOnceWith("i1");
  });

  it("「+N」を選んでいる間に全部並べ直したら(カードを選んだ)、その枠の画像のボタンを選ぶ(「+N」が消えて、選択が落ちないように)", async () => {
    const { rerender } = await render(CardThumbnails, {
      memoId: MEMO_ID,
      name: NAME,
      images: images(THUMBNAIL_SLOTS + 2),
    });
    (list.getByRole("button", { name: /^\+/ }).element() as HTMLElement).focus();
    await rerender({ onremove: vi.fn() });
    await expect
      .element(page.getByRole("button", { name: `${NAME}の画像${THUMBNAIL_SLOTS}を拡大表示` }))
      .toHaveFocus();
  });

  it("画像の外を選んでいるときに並べ直しても、選択は動かさない(本文を選んでカードを選んだとき等)", async () => {
    const outside = document.body.appendChild(document.createElement("button"));
    onTestFinished(() => outside.remove());
    const { rerender } = await render(CardThumbnails, {
      memoId: MEMO_ID,
      name: NAME,
      images: images(THUMBNAIL_SLOTS + 2),
    });
    outside.focus();
    await rerender({ onremove: vi.fn() });
    await expect.poll(() => thumbnails.all()).toHaveLength(THUMBNAIL_SLOTS + 2);
    expect(document.activeElement).toBe(outside);
  });

  it("読めなかった画像(壊れた画像の印)も、「×」で外せる", async () => {
    vi.mocked(loadImage).mockImplementation(async (_memoId, id) =>
      id === "i1" ? undefined : webp(),
    );
    const onremove = vi.fn();
    await render(CardThumbnails, { memoId: MEMO_ID, name: NAME, images: images(2), onremove });
    await expect
      .element(list.getByRole("img", { name: "画像2を読み込めませんでした" }))
      .toBeInTheDocument();
    await userEvent.click(page.getByRole("button", { name: "画像2を削除" }));
    expect(onremove).toHaveBeenCalledExactlyOnceWith("i1");
  });

  it("外せないとき(onremove を渡さない)は、「×」を出さない", async () => {
    await render(CardThumbnails, { memoId: MEMO_ID, name: NAME, images: images(2) });
    await expect.poll(() => thumbnails.all()).toHaveLength(2);
    await expect.element(page.getByRole("button", { name: /を削除/ })).not.toBeInTheDocument();
  });
});

describe("選んでいる画像のボタンが、ほかの端末・タブで画像が外されて消えるとき", () => {
  // カードの中に出す(本文を選ぶため)
  async function inCard(props: { images: MemoImage[]; onremove?: (id: string) => void }) {
    const card = document.body.appendChild(document.createElement("article"));
    onTestFinished(() => card.remove());
    const body = card.appendChild(document.createElement("textarea"));
    return {
      body,
      ...(await render(CardThumbnails, {
        target: card,
        props: { memoId: MEMO_ID, name: NAME, ...props },
      })),
    };
  }

  it.each([
    ["開くボタン", `${NAME}の画像2を拡大表示`, undefined],
    ["「×」", "画像2を削除", vi.fn()],
  ])("%sなら、カードの本文を選ぶ", async (_, name, onremove) => {
    const all = images(3);
    const { body, rerender } = await inCard({ images: all, onremove });
    (page.getByRole("button", { name }).element() as HTMLElement).focus();
    await rerender({ images: [all[0], all[2]] });
    await expect.poll(() => thumbnails.all()).toHaveLength(2);
    expect(document.activeElement).toBe(body);
  });

  it("ほかの画像のボタンを選んでいたら、そのまま", async () => {
    const all = images(3);
    const { rerender } = await inCard({ images: all });
    const kept = page.getByRole("button", { name: `${NAME}の画像1を拡大表示` });
    (kept.element() as HTMLElement).focus();
    await rerender({ images: [all[0], all[2]] });
    await expect.poll(() => thumbnails.all()).toHaveLength(2);
    await expect.element(kept).toHaveFocus();
  });
});

// 大きく見る画面そのものは、ImageViewer のテストで確かめる。ここでは、どの並びのどの画像から開くかだけ
describe("押して大きく見る", () => {
  it("押した画像から、添付した画像の並びで開く", async () => {
    const all = images(3);
    await render(CardThumbnails, { memoId: MEMO_ID, name: NAME, images: all });
    await userEvent.click(page.getByRole("button", { name: `${NAME}の画像2を拡大表示` }));
    expect(viewer.current).toEqual({ items: viewerItems(all), start: 1 });
  });

  it("「+N」を押すと、その枠の画像から開く", async () => {
    const all = images(THUMBNAIL_SLOTS + 2);
    await render(CardThumbnails, { memoId: MEMO_ID, name: NAME, images: all });
    await userEvent.click(
      page.getByRole("button", {
        name: `+3枚 ${NAME}の画像${THUMBNAIL_SLOTS}から拡大表示`,
      }),
    );
    expect(viewer.current).toEqual({ items: viewerItems(all), start: THUMBNAIL_SLOTS - 1 });
  });

  it("外せるときも、画像を押せば開く。「×」を押しても開かない", async () => {
    const all = images(THUMBNAIL_SLOTS + 1);
    await render(CardThumbnails, { memoId: MEMO_ID, name: NAME, images: all, onremove: vi.fn() });
    await userEvent.click(page.getByRole("button", { name: "画像1を削除" }));
    expect(viewer.current).toBeNull();
    await userEvent.click(
      page.getByRole("button", { name: `${NAME}の画像${THUMBNAIL_SLOTS + 1}を拡大表示` }),
    );
    expect(viewer.current).toEqual({ items: viewerItems(all), start: THUMBNAIL_SLOTS });
  });

  it("押しても、選択を今の場所に残す(カードの本文を選んだままにする)", async () => {
    const input = focusedOutsideInput("input");
    await render(CardThumbnails, { memoId: MEMO_ID, name: NAME, images: images(1) });
    await userEvent.click(page.getByRole("button", { name: `${NAME}の画像1を拡大表示` }));
    expect(document.activeElement).toBe(input);
  });
});
