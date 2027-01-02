import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import type { MemoImage } from "#shared/image";
import { memoImage } from "#shared/test/memo";
import { loadImage } from "../../images/load";
import { viewer } from "../../images/viewer/viewer.svelte";
import { loadImageToSave, saveImage } from "../../images/viewer/save-image";
import CardThumbnails, { THUMBNAIL_SLOTS } from "./CardThumbnails.svelte";
import { webp } from "../../../test/images";
import { contrastOver, contrastWithBackground, lineColor } from "../../../test/color";
import { focusedOutsideInput } from "../../../test/outside-input";
import { gate } from "../../../test/gate";
import { spinner } from "../../../test/placement";
import { openDialog } from "../../../test/open-dialog";
import { leadingWarning } from "../../../test/warning";
import { setBrowserTextSize } from "../../../test/text-size";
import { WIDEST_NARROW, setViewport } from "../../../test/viewport";
import { quietPeriod } from "../../../test/wait";

// 画像の読み方は差し替える(1枚の読み方・出し方は、CardThumbnail のテストで確かめている)
vi.mock("../../images/load", () => ({ loadImage: vi.fn() }));
// 保存する画像の読み方と保存の仕方は、save-image のテストで確かめている
vi.mock("../../images/viewer/save-image", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../images/viewer/save-image")>()),
  loadImageToSave: vi.fn(),
  saveImage: vi.fn(async () => {}),
  // 名前の作り方は save-image のテストで確かめている。ここは、画像の形式を渡して作った名前で保存するか
  imageFileName: vi.fn((type: string) => `name-of-${type}`),
}));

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

// 画像ごとに別の Blob を返すよう、読み方を差し替える。返すのは、URL から、それを作った画像の ID を引くもの(どの画像の URL でもなければ undefined)。
// URL を作ったときに渡された Blob で見分ける(読み終える順は決まっていない)
function fakeDistinctImages(): (url: string | undefined) => string | undefined {
  const ids = new Map<unknown, string>();
  vi.mocked(loadImage).mockImplementation(async (_memoId, id) => {
    const blob = webp();
    ids.set(blob, id);
    return blob;
  });
  const { mock } = vi.spyOn(URL, "createObjectURL");
  return (url) => ids.get(mock.calls[mock.results.findIndex(({ value }) => value === url)]?.[0]);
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
  vi.mocked(loadImageToSave).mockReset();
  vi.mocked(loadImageToSave).mockImplementation(async () => webp());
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

describe("付け足している途中の画像の枠", () => {
  const props = { memoId: MEMO_ID, name: NAME };
  const row = page.getByRole("list", { name: "添付した画像", includeHidden: true });
  const slots = row.getByRole("listitem", { includeHidden: true });

  it("画像がないメモでも、付いた後と同じ高さの場所を空ける。画像が付くまで、読み上げに出さない(中が空の並びになるため)", async () => {
    const height = () => row.element().getBoundingClientRect().height;
    const { rerender } = await render(CardThumbnails, { ...props, images: [], waiting: 2 });
    const waiting = height();
    expect(waiting).toBeGreaterThan(0);
    await expect.element(list).not.toBeInTheDocument();
    await rerender({ images: images(2), waiting: 0 });
    await expect.poll(() => thumbnails.all()).toHaveLength(2);
    expect(height()).toBe(waiting);
  });

  it("サムネイルと同じ縁の線を付け、画像と並んでいても読み上げに出さない", async () => {
    await render(CardThumbnails, { ...props, images: images(1), waiting: 1 });
    expect(list.getByRole("listitem").all()).toHaveLength(1);
    const { borderColor, borderWidth } = getComputedStyle(slots.nth(1).element());
    expect([borderColor, borderWidth]).toEqual([lineColor(), "1px"]);
  });

  it.each([
    ["画像と枠を合わせて、枠の数まで出す", 2],
    ["「+N」が出ていれば、足さない", THUMBNAIL_SLOTS + 1],
  ])("選んでいないカードでは、%s(付いた後と同じ高さにするため)", async (_, count) => {
    await render(CardThumbnails, { ...props, images: images(count), waiting: 3 });
    expect(slots.all()).toHaveLength(THUMBNAIL_SLOTS);
  });

  it("選んでいるカードでは、全部の分を出す", async () => {
    await render(CardThumbnails, { ...props, images: images(3), waiting: 3, onremove: () => {} });
    expect(slots.all()).toHaveLength(6);
  });

  it.each([
    ["選んでいる", () => {}],
    ["選んでいない", undefined],
  ])("%sカードでは、最初の枠にだけ、回る印を出す", async (_, onremove) => {
    await render(CardThumbnails, { ...props, images: images(1), waiting: 3, onremove });
    // 画像に重ねたボタンの印と混ざらないように、枠だけを見る
    const waiting = slots.elements().slice(1);
    expect(waiting.map((slot) => spinner(slot) !== null)).toEqual([true, false, false]);
  });
});

// 白い画像は明るいテーマのカードと同じ色で、縁の線がないと、どこにあるか分からない
it("サムネイルと「+N」の縁に、カードの枠と同じ線を出す", async () => {
  await render(CardThumbnails, {
    memoId: MEMO_ID,
    name: NAME,
    images: images(THUMBNAIL_SLOTS + 1),
  });
  for (const button of list.getByRole("button").elements()) {
    const { borderColor, borderWidth, borderRadius } = getComputedStyle(button);
    expect([borderColor, borderWidth]).toEqual([lineColor(), "1px"]);
    // 線が画像の縁に重なる(画像の枠と同じ大きさ)
    const frame = button.closest("li")!.firstElementChild!;
    expect(button.getBoundingClientRect().toJSON()).toEqual(frame.getBoundingClientRect().toJSON());
    expect(borderRadius).toBe(getComputedStyle(frame).borderRadius);
  }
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
      // 枠の背景(ページより一段濃い色。透けない)の上に、薄くした画像を重ねる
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
  const imageOf = fakeDistinctImages();
  const shownIds = () =>
    thumbnails.elements().map((image) => imageOf((image as HTMLImageElement).src));
  const revoked = vi.spyOn(URL, "revokeObjectURL");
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
  await expect.poll(shownIds).toEqual([b.id, c.id]);
  await expect.element(thumbnails.nth(0)).toHaveAccessibleName("画像1");
  expect(revoked.mock.calls.map(([url]) => imageOf(url))).toEqual([a.id]);
});

describe("「+N」の後ろの画像", () => {
  const all = images(THUMBNAIL_SLOTS + 3);
  const before = all.slice(0, THUMBNAIL_SLOTS + 2);
  const behind = () =>
    list.getByRole("button", { name: /^\+/ }).element().closest("li")!.querySelector("img");

  // 替わる前の画像のままだと、「+N」を押して開く画像と違う画像が見える
  it.each([
    {
      change: "ほかの端末で、その枠の画像が外れ、後ろに1枚付いた",
      from: before,
      to: all.filter((_, i) => i !== THUMBNAIL_SLOTS - 1),
      old: all[THUMBNAIL_SLOTS - 1],
      now: all[THUMBNAIL_SLOTS],
    },
    {
      change: "外した1枚目を、元に戻した",
      from: before.slice(1),
      to: before,
      old: all[THUMBNAIL_SLOTS],
      now: all[THUMBNAIL_SLOTS - 1],
    },
  ])("その枠の画像が替わったら、新しい画像に替える($change)", async ({ from, to, old, now }) => {
    const imageOf = fakeDistinctImages();
    const shownId = () => imageOf(behind()?.src);
    const { rerender } = await render(CardThumbnails, {
      memoId: MEMO_ID,
      name: NAME,
      images: from,
    });
    await expect.poll(shownId).toBe(old.id);
    await rerender({ images: to });
    await expect.poll(shownId).toBe(now.id);
  });

  it("その先の画像が外れただけなら、出したまま作り直さない(消えて、ちらつかないように)", async () => {
    const { rerender } = await render(CardThumbnails, {
      memoId: MEMO_ID,
      name: NAME,
      images: before,
    });
    await expect.poll(behind).not.toBeNull();
    const shown = behind();
    // 受け取った変更と同じく、残った画像も、ID が同じ別の物にして渡す
    await rerender({ images: images(THUMBNAIL_SLOTS + 1) });
    await expect.element(list.getByRole("button", { name: /^\+2枚 / })).toBeInTheDocument();
    expect(behind()).toBe(shown);
  });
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
    expect(onremove).toHaveBeenCalledExactlyOnceWith("i1", false);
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
    expect(onremove).toHaveBeenCalledExactlyOnceWith("i1", false);
  });

  it("外せないとき(onremove を渡さない)は、「×」もダウンロードも出さない", async () => {
    await render(CardThumbnails, { memoId: MEMO_ID, name: NAME, images: images(2) });
    await expect.poll(() => thumbnails.all()).toHaveLength(2);
    await expect.element(page.getByRole("button", { name: /を削除/ })).not.toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: /をダウンロード/ }))
      .not.toBeInTheDocument();
  });

  // 幅は、画面の幅 320px・360px・400px のスマホの、カードの中の幅。押せる所を広げた分(文字が 16px なら 4px)の、
  // 4分の3だけ外の点を見る(最も狭い 32px・238px では、広げた分の角どうしが 1px だけ重なり、害はないため)
  it.each([
    [16, 278],
    [16, 318],
    [16, 358],
    [24, 338],
    [32, 238],
    [32, 318],
  ])(
    "文字の大きさ %ipx・幅 %ipx で、「×」とダウンロードは、押せる所のどこを押しても、そのボタンを押す(ほかのボタンと重ならない)",
    async (textSize, width) => {
      await setBrowserTextSize(textSize);
      const { container } = await render(CardThumbnails, {
        memoId: MEMO_ID,
        name: NAME,
        images: images(THUMBNAIL_SLOTS + 2),
        onremove: vi.fn(),
      });
      container.style.cssText = `margin: 40px; width: ${width}px`;
      const buttons = page.getByRole("button", { name: /^画像\d+を(削除|ダウンロード)$/ });
      await expect.poll(() => buttons.all()).toHaveLength((THUMBNAIL_SLOTS + 2) * 2);
      for (const button of buttons.elements()) {
        const shown = button.getBoundingClientRect();
        const out = (textSize / 16) * 3;
        for (const x of [shown.left - out, shown.right + out])
          for (const y of [shown.top - out, shown.bottom + out])
            expect(
              button.contains(document.elementFromPoint(x, y)),
              `${button.ariaLabel} (${x}, ${y})`,
            ).toBe(true);
      }
    },
  );
});

describe("1列に並べる数", () => {
  // 段ごとの枠の数
  async function rows(textSize: number, width: number): Promise<number[]> {
    await setBrowserTextSize(textSize);
    const { container } = await render(CardThumbnails, {
      memoId: MEMO_ID,
      name: NAME,
      images: images(THUMBNAIL_SLOTS + 1),
    });
    container.style.width = `${width}px`;
    const tops = list
      .getByRole("listitem")
      .elements()
      .map((item) => item.getBoundingClientRect().top);
    return [...new Set(tops)].map((top) => tops.filter((other) => other === top).length);
  }

  // 312px・272px は、切り替わる幅(文字の大きさの19.5倍・17倍)
  it.each([
    [16, 312, [THUMBNAIL_SLOTS]],
    [16, 311, [3, 1]],
    [16, 272, [3, 1]],
    [16, 271, [2, 2]],
    [32, 623, [3, 1]],
    [32, 543, [2, 2]],
  ])(
    "文字の大きさ %ipx・カードの中の幅 %ipx では、段ごとに %j 枚(文字に比べてカードが狭いほど、減らす)",
    async (textSize, width, expected) => {
      expect(await rows(textSize, width)).toEqual(expected);
    },
  );

  // 278px は、画面の幅 320px のスマホの、カードの中の幅。556px は、文字が 32px のときの、それと同じ割合の幅
  it.each([
    [16, 278],
    [32, 556],
  ])(
    "文字の大きさ %ipx・カードの中の幅 %ipx で、カードを選んでいても、画像の真ん中は、大きく見るボタンのまま(重ねるボタンが覆わない)",
    async (textSize, width) => {
      // 556px のカードが、画面に収まる広さ
      await setViewport(WIDEST_NARROW);
      await setBrowserTextSize(textSize);
      const { container } = await render(CardThumbnails, {
        memoId: MEMO_ID,
        name: NAME,
        images: images(THUMBNAIL_SLOTS),
        onremove: vi.fn(),
      });
      container.style.width = `${width}px`;
      const buttons = page.getByRole("button", { name: /を拡大表示$/ });
      await expect.poll(() => buttons.all()).toHaveLength(THUMBNAIL_SLOTS);
      for (const button of buttons.elements()) {
        const box = button.getBoundingClientRect();
        const pressed = document.elementFromPoint(
          box.left + box.width / 2,
          box.top + box.height / 2,
        );
        expect(pressed, button.ariaLabel!).toBe(button);
      }
    },
  );
});

describe("選んでいる画像のボタンが、ほかの端末・タブで画像が外されて消えるとき", () => {
  // 本文と「画像を添付」のあるカードの中に出す
  async function inCard(props: { images: MemoImage[]; onremove?: (id: string) => void }) {
    const card = document.body.appendChild(document.createElement("article"));
    onTestFinished(() => card.remove());
    card.appendChild(document.createElement("textarea"));
    const picker = card.appendChild(document.createElement("button"));
    picker.dataset.imagePick = "";
    return {
      picker,
      ...(await render(CardThumbnails, {
        target: card,
        props: { memoId: MEMO_ID, name: NAME, ...props },
      })),
    };
  }

  it.each([
    ["開くボタン", `${NAME}の画像2を拡大表示`, undefined],
    ["「×」", "画像2を削除", vi.fn()],
    ["ダウンロード", "画像2をダウンロード", vi.fn()],
  ])(
    "%sなら、カードの「画像を添付」を選ぶ(押そうとしたキーで、本文を変えないように)",
    async (_, name, onremove) => {
      const all = images(3);
      const { picker, rerender } = await inCard({ images: all, onremove });
      (page.getByRole("button", { name }).element() as HTMLElement).focus();
      await rerender({ images: [all[0], all[2]] });
      await expect.poll(() => thumbnails.all()).toHaveLength(2);
      expect(document.activeElement).toBe(picker);
    },
  );

  it("「画像を添付」のないカード(ゴミ箱)なら、カードの行を選ぶ", async () => {
    const row = document.body.appendChild(document.createElement("li"));
    onTestFinished(() => row.remove());
    row.tabIndex = -1;
    const card = row.appendChild(document.createElement("article"));
    card.dataset.memoId = MEMO_ID;
    card.appendChild(document.createElement("textarea"));
    const all = images(3);
    const { rerender } = await render(CardThumbnails, {
      target: card,
      props: { memoId: MEMO_ID, name: NAME, images: all },
    });
    const name = `${NAME}の画像2を拡大表示`;
    (page.getByRole("button", { name }).element() as HTMLElement).focus();
    await rerender({ images: [all[0], all[2]] });
    await expect.poll(() => thumbnails.all()).toHaveLength(2);
    expect(document.activeElement).toBe(row);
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

describe("ダウンロード(カードを選んでいる間)", () => {
  const alert = page.getByRole("alert");
  // position 枚目の画像をダウンロードできなかった知らせの文
  const failedText = (position: number) =>
    `画像${position}をダウンロードできませんでした。しばらくしてから、再度試してください。`;

  async function selected(count = 3) {
    return render(CardThumbnails, {
      memoId: MEMO_ID,
      name: NAME,
      images: images(count),
      onremove: vi.fn(),
    });
  }

  it("押すと、その画像を読み、画像の形式から作った名前で保存する。大きく見る画面は開かない", async () => {
    // 形式は、ほかの画像と違うものにする(決まった形式で名前を作っていたら気付けるように)
    const blob = new Blob(["image"], { type: "image/x-test" });
    vi.mocked(loadImageToSave).mockResolvedValue(blob);
    await selected();
    await userEvent.click(page.getByRole("button", { name: "画像2をダウンロード" }));
    await vi.waitFor(() => expect(saveImage).toHaveBeenCalledOnce());
    expect(loadImageToSave).toHaveBeenCalledWith(MEMO_ID, "i1");
    const [saved, fileName] = vi.mocked(saveImage).mock.lastCall!;
    expect(saved).toBe(blob);
    expect(fileName).toBe(`name-of-${blob.type}`);
    expect(viewer.current).toBeNull();
  });

  it("モーダルの dialog が開いている間に読めなかったら、閉じたときに知らせを入れ直して読ませる(後ろの知らせは、読み上げに出ないため)", async () => {
    const { opened, open } = gate();
    vi.mocked(loadImageToSave).mockImplementation(async () => {
      await opened;
      return undefined;
    });
    await selected();
    await userEvent.click(page.getByRole("button", { name: "画像2をダウンロード" }));
    const dialog = openDialog();
    open();
    const failed = alert.getByText(failedText(2));
    await expect.element(failed).toBeInTheDocument();
    const before = failed.element();
    dialog.close();
    await expect.poll(() => failed.query() ?? before).not.toBe(before);
  });

  it("カードごと止まっている間(サインイン画面に切り替わった)に読めなかったら、また使えるようになったときに知らせを入れ直して読ませる", async () => {
    vi.mocked(loadImageToSave).mockResolvedValue(undefined);
    const { container } = await selected();
    const download = page.getByRole("button", { name: "画像2をダウンロード" });
    await expect.element(download).toBeVisible();
    const pressed = download.element() as HTMLElement;
    container.inert = true;
    // 止まっている間は押せないため、押した後に止まったことの代わりに、押した知らせを直に送る
    pressed.click();
    const failed = () => container.querySelector('[role="alert"]')!.firstElementChild;
    await expect.poll(failed).not.toBeNull();
    const before = failed();
    container.inert = false;
    await expect.poll(failed).not.toBe(before);
    expect(failed()).toHaveTextContent(failedText(2));
  });

  it("押すまでは、保存する画像を読まない(カードを選ぶたびに、全部の大きい画像を落とさないように)", async () => {
    await selected();
    await expect.poll(() => thumbnails.all()).toHaveLength(3);
    await quietPeriod();
    expect(loadImageToSave).not.toHaveBeenCalled();
  });

  it("読み終えるまでは、押したボタンを待っている見た目にし、保存しない", async () => {
    const { opened, open } = gate();
    vi.mocked(loadImageToSave).mockImplementation(async () => {
      await opened;
      return webp();
    });
    await selected();
    const button = page.getByRole("button", { name: "画像2をダウンロード" });
    await userEvent.click(button);
    await expect.element(button).toHaveAttribute("aria-busy", "true");
    await expect
      .element(page.getByRole("button", { name: "画像1をダウンロード" }))
      .toHaveAttribute("aria-busy", "false");
    expect(saveImage).not.toHaveBeenCalled();

    open();
    await expect.element(button).toHaveAttribute("aria-busy", "false");
    expect(saveImage).toHaveBeenCalledOnce();
  });

  it("保存し終えるまでも(共有の画面を閉じるまで)、押したボタンを待っている見た目にする(続けて押して、2回保存しないように)", async () => {
    const { opened, open } = gate();
    vi.mocked(saveImage).mockImplementation(() => opened);
    onTestFinished(() => {
      vi.mocked(saveImage).mockReset();
    });
    await selected();
    const button = page.getByRole("button", { name: "画像2をダウンロード" });
    await userEvent.click(button);
    await vi.waitFor(() => expect(saveImage).toHaveBeenCalledOnce());
    await expect.element(button).toHaveAttribute("aria-busy", "true");

    open();
    await expect.element(button).toHaveAttribute("aria-busy", "false");
  });

  it("読めなかったら(サーバにもない・通信の失敗等)、何枚目の画像をダウンロードできなかったかと、後で試すことを、注意の印を付けて、すぐ読み上げる囲みに出す", async () => {
    vi.mocked(loadImageToSave).mockResolvedValue(undefined);
    await selected();
    await userEvent.click(page.getByRole("button", { name: "画像2をダウンロード" }));
    await expect.element(alert).toHaveTextContent(failedText(2));
    expect(leadingWarning(alert.element().firstElementChild!)).not.toBeNull();
    expect(saveImage).not.toHaveBeenCalled();
  });

  describe("ダウンロードできなかった知らせ", () => {
    async function failed() {
      vi.mocked(loadImageToSave).mockResolvedValue(undefined);
      const rendered = await selected();
      await userEvent.click(page.getByRole("button", { name: "画像2をダウンロード" }));
      await expect.element(alert).toHaveTextContent(failedText(2));
      return rendered;
    }

    it("次にダウンロードを押したら、読み始めた時点で消し、保存できれば出さない", async () => {
      await failed();
      const { opened, open } = gate();
      vi.mocked(loadImageToSave).mockImplementation(async () => {
        await opened;
        return webp();
      });
      await userEvent.click(page.getByRole("button", { name: "画像1をダウンロード" }));
      await expect.element(alert).toBeEmptyDOMElement();
      open();
      await vi.waitFor(() => expect(saveImage).toHaveBeenCalledOnce());
      await quietPeriod();
      await expect.element(alert).toBeEmptyDOMElement();
    });

    it("前の画像が外されたら、今の並びで何枚目かを出し直す。その画像が外されたら消す", async () => {
      const all = images(3);
      const { rerender } = await failed();
      await rerender({ images: [all[1], all[2]] });
      await expect.element(alert).toHaveTextContent(failedText(1));
      await rerender({ images: [all[2]] });
      await expect.element(alert).toBeEmptyDOMElement();
    });

    it("カードから離れたら消し、また選んでも出さない", async () => {
      const { rerender } = await failed();
      await rerender({ onremove: undefined });
      await expect.element(alert).not.toBeInTheDocument();
      await rerender({ onremove: vi.fn() });
      await expect.element(alert).toBeEmptyDOMElement();
    });

    it("読んでいる間にカードから離れたら、読めなくても出さない", async () => {
      const { opened, open } = gate();
      vi.mocked(loadImageToSave).mockImplementation(async () => {
        await opened;
        return undefined;
      });
      const { rerender } = await selected();
      await userEvent.click(page.getByRole("button", { name: "画像2をダウンロード" }));
      await rerender({ onremove: undefined });
      open();
      await quietPeriod();
      await rerender({ onremove: vi.fn() });
      await expect.element(alert).toBeEmptyDOMElement();
    });
  });
});
