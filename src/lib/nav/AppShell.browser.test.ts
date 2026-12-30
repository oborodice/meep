import { createRawSnippet, tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { MAX_CATEGORY_NAME_LENGTH } from "#shared/category";
import { category } from "#shared/test/categories";
import { isInert } from "../../test/inert";
import { isOneLine } from "../../test/one-line";
import { borderContrast, cssColor, lineColor } from "../../test/color";
import { fakeCategories, resetCategories } from "../../test/fake-categories.svelte";
import { resetMemos } from "../../test/fake-memos.svelte";
import { ALL, TRASH, categoryRoute, type Route } from "./routes";
import { fakeRoute, resetRoute } from "../../test/fake-route.svelte";
import { fakeSyncStatus, resetSyncStatus } from "../../test/fake-sync-status.svelte";
import AppShell from "./AppShell.svelte";
// アプリと同じく、ブラウザが履歴ごとの位置に戻すのを止める(戻すと、ページが動いたことに気付けない)
import "./kept-place";
import { APP_NAME } from "../app-name";
import { readSidebarOpen, saveSidebarOpen } from "./sidebar-open";
import { scrollPageTo } from "../../test/scroll";
import { emulateMedia, normalSpeedAnimations } from "../../test/chromium";
import { setBrowserTextSize } from "../../test/text-size";
import { NARROW, WIDE, setViewport } from "../../test/viewport";
import { animationsDone, quietPeriod } from "../../test/wait";
import { nextFrame } from "../../test/frame";
import { allowFocusLoss } from "../../test/focus-guard";
import { markHistory } from "../../test/history";
import { overlaps } from "../../test/overlaps";
import { centerOf } from "../../test/point";
import { isVisuallyHidden } from "../../test/visually-hidden";
import { emulateTouchScreen, touchSize } from "../../test/touch";

// 本物は URL を書き換えるため、置き換える。vi.mock はファイルの頭に移されて先に動くため、中で読み込む
vi.mock("../categories/categories.svelte", async () => ({
  categories: (await import("../../test/fake-categories.svelte")).fakeCategories,
}));
vi.mock("./route.svelte", async () => ({
  route: (await import("../../test/fake-route.svelte")).fakeRoute,
}));
// 画面が古いときに、サイドバーのカテゴリのボタンを止めるため
vi.mock("../sync/sync-status.svelte", async () => ({
  syncStatus: (await import("../../test/fake-sync-status.svelte")).fakeSyncStatus,
}));
// サイドバーのカテゴリの削除のボタンが、中のメモを数えるため
vi.mock("../memos/memos.svelte", async () => ({
  memos: (await import("../../test/fake-memos.svelte")).fakeMemos,
}));

const menuButton = page.getByRole("button", { name: "メニュー" });
// 閉じたサイドバーは見えなくなり、読み上げの対象からも外れる。閉じたことを確かめるため、見えないものも探す
const sidebar = page.getByRole("navigation", { name: "メニュー", includeHidden: true });
const header = page.getByRole("banner");
const title = page.getByRole("heading", { level: 1 });
const content = page.getByText("画面の中身");
const action = page.getByText("右の部品");
const notice = page.getByText("下の知らせ");

// height: 画面の中身の高さ(スクロールさせるときに指定する)
function show(height?: string) {
  const style = height ? ` style="height: ${height}"` : "";
  return render(AppShell, {
    actions: createRawSnippet(() => ({ render: () => "<span>右の部品</span>" })),
    children: createRawSnippet(() => ({ render: () => `<p${style}>画面の中身</p>` })),
    notices: createRawSnippet(() => ({ render: () => "<p>下の知らせ</p>" })),
  });
}

beforeEach(() => {
  resetRoute();
  resetCategories();
  resetMemos();
  resetSyncStatus();
});

// 引き出したサイドバーは、履歴に印を足し、消えるときに戻す。戻り終えるのを待つ(待たないと、次のテストで足した印が戻されてしまう)
let mark: ReturnType<typeof markHistory>;
beforeEach(() => {
  mark = markHistory();
});
afterEach(async () => {
  await mark.settled();
});

// 上の列の下端より下から始まるか(上の列の裏に隠れないか)。
// サイドバーは、上の列の高さが変わったという知らせ(ResizeObserver)を受けて、少し後に動くため、待つ
async function expectBelowHeader(element: Element) {
  await expect
    .poll(
      () => element.getBoundingClientRect().top - header.element().getBoundingClientRect().bottom,
    )
    .toBeGreaterThanOrEqual(0);
}

// サイドバーの列(サイドバーを包み、幅を変えて開け閉めする所)
function column(): Element {
  return sidebar.element().parentElement!;
}

// 知らせの囲み(知らせを包み、サイドバーの開け閉めと一緒に動く所)
function noticesArea(): Element {
  return notice.element().parentElement!;
}

// メニューのボタンを押し、動き始めたところで返す。Playwright のクリックは、遅いと、動き(0.3秒)が終わってから返るため使わない
async function startSlide() {
  (menuButton.element() as HTMLElement).click();
  await tick();
}

// 狭い画面で、引き出したサイドバーの外を覆う幕(押すと閉じる)。読み上げに出さないため、名前では探せない。
// 押すと引き出しのチェックボックスを切り替える(その label である)ことで探す
function overlay() {
  const toggle = document.getElementById("sidebar") as HTMLInputElement;
  expect(toggle.labels).toHaveLength(1);
  return page.elementLocator(toggle.labels![0]);
}

describe("狭い画面と広い画面の境目をまたいだとき(窓の幅・画面の向きを変えた)", () => {
  // サイドバーの列(中も含む)と、知らせの囲みで動いているもの
  function slides() {
    return [...column().getAnimations({ subtree: true }), ...noticesArea().getAnimations()];
  }

  // 境目をまたいだときに止めた動きを、戻すまで待つ(戻すのは2回描画した後。余裕をみて、その倍)
  async function nextFrames() {
    await nextFrame();
    await nextFrame();
  }

  it.each([
    ["広い画面から狭い画面", WIDE, NARROW],
    ["狭い画面から広い画面", NARROW, WIDE],
  ])(
    "%sになっても、サイドバーも知らせも動かさない(開け閉めしたのではないため)",
    async (_, from, to) => {
      await setViewport(from);
      await show();
      await expect.element(menuButton).toBeVisible();
      await nextFrames();
      await setViewport(to);
      await new Promise(requestAnimationFrame);
      expect(slides()).toEqual([]);
    },
  );

  it("またいだ後に開け閉めすれば、いつもどおり滑らせる", async () => {
    await normalSpeedAnimations();
    await setViewport(WIDE);
    await show();
    await setViewport(NARROW);
    await nextFrames();
    await startSlide();
    expect(slides()).not.toEqual([]);
  });

  describe("選んでいた所が見えなくなったら、見えている方のメニューのボタンを選ぶ(選択をページの頭に落とさない)", () => {
    it.each([
      ["広い画面から狭い画面", WIDE, NARROW],
      ["狭い画面から広い画面", NARROW, WIDE],
    ])("%sにして、メニューのボタンが入れ替わったとき", async (_, from, to) => {
      await setViewport(from);
      await show();
      (menuButton.element() as HTMLButtonElement).focus();
      await setViewport(to);
      await expect.element(menuButton).toHaveFocus();
    });

    it("広い画面のサイドバーの中を選んでいて、狭い画面にした(サイドバーは閉じて隠れる)", async () => {
      await setViewport(WIDE);
      await show();
      const link = page.getByRole("link", { name: "全てのメモ" });
      (link.element() as HTMLElement).focus();
      await setViewport(NARROW);
      await expect.element(menuButton).toHaveFocus();
    });

    it("引き出したサイドバーの中を選んでいて、サイドバーを閉じている広い画面にした", async () => {
      saveSidebarOpen(false);
      await setViewport(NARROW);
      await show();
      await menuButton.click();
      await expect.element(page.getByRole("link", { name: "全てのメモ" })).toHaveFocus();
      await setViewport(WIDE);
      await expect.element(menuButton).toHaveFocus();
    });

    it("サイドバーから開いた確かめの画面を、またいだ後に閉じた(開いたボタンが隠れている)", async () => {
      fakeCategories.list = [category("c1", "買い物")];
      await setViewport(WIDE);
      await show();
      await page.getByRole("button", { name: "「買い物」を削除" }).click();
      await expect.element(page.getByRole("dialog")).toBeVisible();
      await setViewport(NARROW);
      await userEvent.keyboard("{Escape}");
      await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
      await expect.element(menuButton).toHaveFocus();
    });
  });

  it("見えるかを調べられないブラウザ(Safari 17.4 より前)では、選び直さず、エラーにもしない", async () => {
    // 選び直さず、選択がページの頭に落ちることを確かめるため
    allowFocusLoss();
    const { checkVisibility } = Element.prototype;
    // @ts-expect-error 古いブラウザにないものを消す
    delete Element.prototype.checkVisibility;
    onTestFinished(() => {
      Element.prototype.checkVisibility = checkVisibility;
    });
    const errors: unknown[] = [];
    const collect = (e: ErrorEvent) => errors.push(e.error);
    addEventListener("error", collect);
    onTestFinished(() => removeEventListener("error", collect));
    await setViewport(NARROW);
    await show();
    (menuButton.element() as HTMLButtonElement).focus();
    await setViewport(WIDE);
    await quietPeriod();
    expect(errors).toEqual([]);
    expect(document.activeElement).toBe(document.body);
  });

  it("引き出したまま広い画面にして、狭い画面に戻したら、閉じている(勝手に引き出さない)", async () => {
    await setViewport(NARROW);
    await show();
    await menuButton.click();
    await expect.element(sidebar).toBeVisible();
    await setViewport(WIDE);
    await expect.poll(() => isInert(content.element())).toBe(false);
    await setViewport(NARROW);
    await expect.element(sidebar).not.toBeVisible();
    await expect.element(menuButton).toHaveAttribute("aria-expanded", "false");
    expect(isInert(content.element())).toBe(false);
  });
});

// 境目は、文字の大きさに合わせて動く(20px なら 960px から、12px なら 576px から広い画面)。
// 16px では、境目を px で決めても同じになるため、ほかの大きさの、境目のすぐ手前とちょうどで見る
describe("ブラウザの文字の大きさを変えているとき", () => {
  // サイドバーが、中身の上に重なっているか(狭い画面の引き出し)。横に並べた広い画面では、重ならない
  const coversContent = () =>
    overlaps(
      sidebar.element().getBoundingClientRect(),
      page.getByRole("main").element().getBoundingClientRect(),
    );

  it("大きい文字: サイドバーを中身に重ねて引き出す幅では、後ろの中身を操作できなくする", async () => {
    await setBrowserTextSize(20);
    await setViewport({ width: 959, height: 800 });
    await show();
    await menuButton.click();
    await expect.element(sidebar).toBeVisible();
    await animationsDone(column());
    expect(coversContent()).toBe(true);
    expect(isInert(content.element())).toBe(true);
  });

  it("小さい文字: 引き出したまま、横に並べる幅に広げたら、中身を操作できるようにする", async () => {
    await setBrowserTextSize(12);
    await setViewport({ width: 575, height: 800 });
    await show();
    await menuButton.click();
    await expect.poll(() => isInert(content.element())).toBe(true);
    await setViewport({ width: 576, height: 800 });
    await expect.poll(() => isInert(content.element())).toBe(false);
    await animationsDone(column());
    expect(coversContent()).toBe(false);
  });
});

it("知らせの囲みは画面の中身に重なるが、中身を押せる", async () => {
  await show();
  await expect.element(content).toBeVisible();
  const { x, y } = centerOf(content.element());
  expect(noticesArea().getBoundingClientRect().top).toBeLessThan(y);
  expect(document.elementFromPoint(x, y)).toBe(content.element());
});

it("上の列に、今の画面の名前と、右に置くものを出し、その下に画面の中身を出す", async () => {
  await show();
  await expect.element(title).toHaveTextContent("全てのメモ");
  await expect.element(action).toBeVisible();
  await expect.element(content).toBeVisible();
  fakeRoute.current = TRASH;
  await expect.element(title).toHaveTextContent("ゴミ箱");
});

describe("メモへ移動(サイドバーを飛ばす)", () => {
  const skip = page.getByRole("link", { name: "メモへ移動" });

  function showWith(children: string) {
    return render(AppShell, {
      actions: createRawSnippet(() => ({ render: () => "<span>右の部品</span>" })),
      children: createRawSnippet(() => ({ render: () => children })),
    });
  }

  it("最初の Tab で選ばれ、選んでいる間だけ見える。出ても上の列の並びはずれない", async () => {
    await setViewport(WIDE);
    await showWith("<p>画面の中身</p>");
    expect(isVisuallyHidden(skip.element())).toBe(true);
    const places = () =>
      [menuButton, title, action].map((item) => item.element().getBoundingClientRect().toJSON());
    const before = places();
    await userEvent.tab();
    await expect.element(skip).toHaveFocus();
    expect(skip.element().getBoundingClientRect().width).toBeGreaterThan(50);
    expect(places()).toEqual(before);
    await userEvent.tab();
    await expect.element(menuButton).toHaveFocus();
    expect(isVisuallyHidden(skip.element())).toBe(true);
  });

  // 中はページと同じ色のため、押せる所と分かるのは枠の線だけ
  it.each(["light", "dark"])("%s のテーマで、枠は下の背景との比が3以上", async (theme) => {
    document.documentElement.dataset.theme = theme;
    await setViewport(WIDE);
    await showWith("<p>画面の中身</p>");
    await userEvent.tab();
    await expect.element(skip).toHaveFocus();
    expect(await borderContrast(skip.element())).toBeGreaterThanOrEqual(3);
  });

  it.each([
    ["広い画面", WIDE],
    ["狭い画面", NARROW],
  ])("%s: 押すと、中身の最初の入力欄を選び、URL・履歴は変えない", async (_, size) => {
    await setViewport(size);
    await showWith("<div><p>説明</p><textarea>一つ目</textarea><textarea>二つ目</textarea></div>");
    const { href } = location;
    const length = history.length;
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("textbox").first()).toHaveFocus();
    expect(location.href).toBe(href);
    expect(history.length).toBe(length);
  });

  it("入力欄がなければ、空の文言を選ぶ", async () => {
    await setViewport(WIDE);
    await showWith('<p tabindex="-1" data-empty-message>ゴミ箱は空です。</p>');
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByText("ゴミ箱は空です。")).toHaveFocus();
  });

  it("狭い画面で引き出している間に押すと、閉じてから中身の入力欄を選ぶ", async () => {
    await setViewport(NARROW);
    await showWith("<textarea>一つ目</textarea>");
    await menuButton.click();
    await expect.element(sidebar).toBeVisible();
    (skip.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("textbox")).toHaveFocus();
    await expect.element(menuButton).toHaveAttribute("aria-expanded", "false");
  });
});

describe("今の画面の名前を、上の列のほかにも伝える", () => {
  // 画面の名前の読み上げ(画面の外の、読み上げだけの囲み)
  const announcement = page.getByRole("status");

  it("タブの題を「画面の名前 - アプリ名」にし、移ったら変える。名前がまだないカテゴリはアプリ名だけ", async () => {
    fakeCategories.list = [category("c1", "買い物")];
    await show();
    expect(document.title).toBe(`全てのメモ - ${APP_NAME}`);
    fakeRoute.current = categoryRoute("c1");
    await expect.poll(() => document.title).toBe(`買い物 - ${APP_NAME}`);
    fakeRoute.current = categoryRoute("missing");
    await expect.poll(() => document.title).toBe(APP_NAME);
  });

  it("消えたら(サインアウト等)、タブの題をアプリ名に戻す", async () => {
    const { unmount } = await show();
    unmount();
    expect(document.title).toBe(APP_NAME);
  });

  it("画面を移ったら、その画面の名前を読み上げる", async () => {
    fakeCategories.list = [category("c1", "買い物")];
    await show();
    fakeRoute.current = categoryRoute("c1");
    await expect.element(announcement).toHaveTextContent("買い物");
  });
});

it("上の列の下に、ほかの線と同じ色の線を引く(スクロールした中身との境目が分かるように)", async () => {
  await show();
  await expect.element(header).toBeVisible();
  const style = getComputedStyle(header.element());
  expect(style.borderBottomWidth).toBe("1px");
  expect(style.borderBottomColor).toBe(lineColor());
});

it("画面の中身は、中身が少なくても、上の列の下の高さいっぱいまで広げる(空のときの文言を上下の真ん中に出すため)", async () => {
  await show();
  await expect.element(content).toBeVisible();
  const main = page.getByRole("main").element().getBoundingClientRect();
  expect(main.top).toBe(header.element().getBoundingClientRect().bottom);
  expect(Math.abs(main.bottom - window.innerHeight)).toBeLessThan(1);
});

it("カテゴリの画面では、カテゴリの名前を出す(名前を変えたら変わる)", async () => {
  fakeCategories.list = [category("c1", "買い物")];
  fakeRoute.current = categoryRoute("c1");
  await show();
  await expect.element(title).toHaveTextContent("買い物");
  fakeCategories.list = [category("c1", "食べ物")];
  await expect.element(title).toHaveTextContent("食べ物");
});

it("名前を下の行に分ける幅では、カテゴリの名前が後から出ても、上の列の高さは変わらない(中身がずれないように)", async () => {
  await emulateTouchScreen();
  await setBrowserTextSize(32);
  await setViewport({ width: 320, height: 568 });
  fakeRoute.current = categoryRoute("c1");
  await show();
  const height = () => header.element().getBoundingClientRect().height;
  const before = height();
  fakeCategories.list = [category("c1", "買い物")];
  await expect.element(title).toHaveTextContent("買い物");
  expect(height()).toBe(before);
});

it("ないカテゴリ(読み終える前・消された)の画面では、名前を空にする", async () => {
  fakeRoute.current = categoryRoute("none");
  await show();
  await expect.element(title).toHaveTextContent("");
});

// 名前を広げる・畳む等、名前そのものの振る舞いは PageTitle.browser.test.ts で確かめる。ここでは上の列との組み合わせを見る
describe("長い名前", () => {
  const LONG = "とても長いカテゴリの名前".repeat(4);
  const expandButton = title.getByRole("button");

  beforeEach(async () => {
    await setViewport(NARROW);
    fakeCategories.list = [category("c1", LONG)];
    fakeRoute.current = categoryRoute("c1");
  });

  it("指で触る端末(スマホ)で、押せる名前を高くしても、上の列の高さ(56px)は変えない", async () => {
    await emulateTouchScreen();
    await show();
    await expect.element(expandButton).toBeInTheDocument();
    expect(header.element().getBoundingClientRect().height).toBe(56);
  });

  it("名前の方を縮め、右に置くものは押し縮めない(広げても)", async () => {
    await show();
    for (const press of [false, true]) {
      if (press) await expandButton.click();
      // 右に置くものは押し縮められず(文字が折れず、1行のまま)、画面の中に収まったまま
      const right = action.element();
      expect(right.getBoundingClientRect().right).toBeLessThanOrEqual(NARROW.width);
      expect(right.scrollWidth).toBeLessThanOrEqual(right.clientWidth);
      expect(isOneLine(right)).toBe(true);
    }
  });

  it("広げると上の列が高くなり、中身はその下に出す(名前と中身が重ならない)", async () => {
    await show();
    await expandButton.click();
    expect(header.element().getBoundingClientRect().bottom).toBeGreaterThanOrEqual(
      expandButton.element().getBoundingClientRect().bottom,
    );
    await expectBelowHeader(content.element());
  });

  it("広げて上の列が高くなったら、ページの上で隠れる高さも、その高さにする", async () => {
    await show();
    await expandButton.click();
    const height = header.element().getBoundingClientRect().height;
    expect(height).toBeGreaterThan(56);
    await expect
      .poll(() => getComputedStyle(document.documentElement).scrollPaddingTop)
      .toBe(`${height}px`);
  });

  it("文字の大きさが2倍で幅 320px のスマホでは、最も長い名前を広げても、上の列が画面に収まり、ボタンは名前の上に残る", async () => {
    await setBrowserTextSize(32);
    await setViewport({ width: 320, height: 568 });
    await emulateTouchScreen();
    fakeCategories.list = [category("c1", "あ".repeat(MAX_CATEGORY_NAME_LENGTH))];
    await show();
    await expandButton.click();
    await expect.element(expandButton).toHaveAttribute("aria-expanded", "true");
    const name = expandButton.element().getBoundingClientRect();
    expect(menuButton.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
    expect(menuButton.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(name.top);
    expect(name.bottom).toBeLessThanOrEqual(window.innerHeight);
  });

  it("広げて上の列が高くなっても、知らせの囲みは、その下から画面の下まで(知らせが、上の列の裏に入らないように)", async () => {
    await show();
    await expandButton.click();
    await expectBelowHeader(noticesArea());
    expect(noticesArea().getBoundingClientRect().top).toBe(
      header.element().getBoundingClientRect().bottom,
    );
    expect(noticesArea().getBoundingClientRect().bottom).toBe(window.innerHeight);
  });

  it("広い画面でも、広げたまま下へスクロールすると、横に並べたサイドバーは上の列の下に止まる", async () => {
    // 広い画面(768px 以上)のうち、長い名前が切れる幅
    await setViewport({ width: 800, height: 800 });
    // 横に並べたサイドバーは、スクロールしたときに止まる位置だけが上の列の高さで決まるため、中身を長くしてスクロールする
    await show("3000px");
    await expect.element(sidebar).toBeVisible();
    await expandButton.click();
    await expect.element(expandButton).toHaveAttribute("aria-expanded", "true");
    scrollPageTo(1000);
    await expect.poll(() => window.scrollY).toBe(1000);
    await expectBelowHeader(sidebar.element());
  });

  it("広げたままサイドバーを引き出しても、上の列の下から出す", async () => {
    await show();
    await expandButton.click();
    await menuButton.click();
    await expect.element(sidebar).toBeVisible();
    await expectBelowHeader(sidebar.element());
  });
});

it("指で触る端末(スマホ)では、メニューのボタンを指で押す大きさにし、上の列の高さ(56px)は変えない", async () => {
  await emulateTouchScreen();
  await show();
  const box = menuButton.element().getBoundingClientRect();
  expect([box.width, box.height]).toEqual([touchSize(), touchSize()]);
  expect(header.element().getBoundingClientRect().height).toBe(56);
});

describe("狭い画面", () => {
  beforeEach(async () => {
    await setViewport(NARROW);
  });

  it("サイドバーは閉じて始め、メニューで引き出し、外を押すと閉じる", async () => {
    await show();
    await expect.element(sidebar).not.toBeVisible();
    await menuButton.click();
    await expect.element(sidebar).toBeVisible();
    await expect.element(menuButton).toHaveAttribute("aria-expanded", "true");
    await overlay().click({ position: { x: 380, y: 400 } });
    await expect.element(sidebar).not.toBeVisible();
  });

  it("一覧の途中で引き出し、閉じても、ページは動かない", async () => {
    await show("3000px");
    scrollPageTo(1000);
    // click() は、押す前に、上の列のボタンまでページをスクロールする
    (menuButton.element() as HTMLElement).click();
    await expect.element(sidebar.getByRole("link").first()).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await expect.element(menuButton).toHaveFocus();
    expect(window.scrollY).toBe(1000);
  });

  it("一覧の途中で、引き出しの仕組みのチェックボックスが選ばれて、メニューのボタンに戻しても、ページは動かない", async () => {
    await show("3000px");
    scrollPageTo(1000);
    document.getElementById("sidebar")!.focus({ preventScroll: true });
    await expect.element(menuButton).toHaveFocus();
    expect(window.scrollY).toBe(1000);
  });

  it("一覧の途中で、選んでいたメニューのボタンが幅の変化で隠れて、もう一方を選んでも、ページは動かない", async () => {
    await show("3000px");
    scrollPageTo(1000);
    const narrow = menuButton.element() as HTMLElement;
    narrow.focus({ preventScroll: true });
    await setViewport(WIDE);
    await expect.poll(() => document.activeElement === narrow).toBe(false);
    await expect.element(menuButton).toHaveFocus();
    expect(window.scrollY).toBe(1000);
  });

  it("外を覆う幕は、読み上げに出さない(広い画面で読み上げから押すと、隠れた引き出しが開いたことになり、後で狭くしたときに勝手に開くため)", async () => {
    await show();
    await expect.element(overlay()).toHaveAttribute("aria-hidden", "true");
    await expect.element(overlay()).not.toHaveAccessibleName();
    expect(page.getByLabelText("メニューを閉じる").query()).toBeNull();
  });

  it("引き出しても上の列の下から出し(一番上の項目を上の列の裏に隠さない)、同じメニューのボタンで閉じられる", async () => {
    await show();
    await menuButton.click();
    await expect.element(sidebar).toBeVisible();
    await expectBelowHeader(sidebar.element());
    await menuButton.click();
    await expect.element(sidebar).not.toBeVisible();
  });

  it("今のカテゴリを消して、全てのメモに移っても、引き出したサイドバーは開いたまま(選んで移ったのではないため)", async () => {
    fakeCategories.list = [category("c1", "買い物")];
    fakeRoute.current = categoryRoute("c1");
    // 本物と同じく、消したら並びから外し、移ったら今の画面を変える
    fakeCategories.remove.mockImplementationOnce((id: string) => {
      fakeCategories.list = fakeCategories.list.filter((item) => item.id !== id);
    });
    fakeRoute.replace.mockImplementationOnce((to: Route) => {
      fakeRoute.current = to;
    });
    await show();
    await menuButton.click();
    await page.getByRole("button", { name: "「買い物」を削除" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "削除", exact: true }).click();
    await expect.element(title).toHaveTextContent("全てのメモ");
    expect(fakeRoute.replace).toHaveBeenCalledExactlyOnceWith(ALL);
    await expect.element(sidebar).toBeVisible();
    await expect.element(menuButton).toHaveAttribute("aria-expanded", "true");
  });

  it("画面を選んだら、引き出したサイドバーを閉じる", async () => {
    await show();
    await menuButton.click();
    await page.getByRole("link", { name: "ゴミ箱" }).click();
    await expect.element(sidebar).not.toBeVisible();
  });

  it("「戻る」で閉じ、今の画面に留まる(後ろの画面だけが移らないように)。選んでいる場所はメニューのボタンに戻す", async () => {
    // 今の画面の履歴を足し、目印にする。テストの始めの履歴まで戻ったら、前の画面に移ったことになる
    history.pushState(null, "");
    mark = markHistory();
    await show();
    await menuButton.click();
    await expect.element(page.getByRole("link", { name: "全てのメモ" })).toHaveFocus();
    history.back();
    await expect.element(menuButton).toHaveAttribute("aria-expanded", "false");
    await expect.element(menuButton).toHaveFocus();
    await mark.settled();
    await quietPeriod();
    expect(history.state).toEqual(mark.state);
  });

  it("画面を選んで閉じたら、選んだ画面のまま(閉じるときに、履歴を戻さない)", async () => {
    // 本物は、引き出したときの印を、選んだ画面に置き換える(route のテスト)
    const chosen = { chosen: true };
    fakeRoute.go.mockImplementation(() => history.replaceState(chosen, ""));
    await show();
    await menuButton.click();
    await page.getByRole("link", { name: "ゴミ箱" }).click();
    await expect.element(menuButton).toHaveAttribute("aria-expanded", "false");
    await quietPeriod();
    expect(history.state).toEqual(chosen);
    expect(fakeRoute.go).toHaveBeenCalledExactlyOnceWith(TRASH);
    // 選んだ画面の履歴を、テストの終わりに戻り終えたかの目印にする
    mark = markHistory();
  });

  describe("キーボード・読み上げ", () => {
    // 引き出したままか。閉じ始めても、隠れるまで少し待つため(daisyUI)、見えるかではなく、ボタンの状態で見る
    async function expectStillOpen() {
      await quietPeriod();
      await expect.element(menuButton).toHaveAttribute("aria-expanded", "true");
    }

    it("引き出したら、選んでいる場所を、サイドバーの今の画面の項目に移す", async () => {
      fakeCategories.list = [category("c1", "買い物")];
      fakeRoute.current = categoryRoute("c1");
      await show();
      await menuButton.click();
      await expect.element(page.getByRole("link", { name: "買い物" })).toHaveFocus();
    });

    it("カテゴリを足して閉じたら、メニューのボタンを選ぶ(足したカテゴリの行は、閉じたサイドバーの中のため)", async () => {
      fakeCategories.add.mockImplementation((name: string) => {
        const added = category("new", name);
        fakeCategories.list = [...fakeCategories.list, added];
        return added;
      });
      await show();
      await menuButton.click();
      await page.getByRole("button", { name: "カテゴリを追加" }).click();
      await userEvent.keyboard("仕事{Enter}");
      await expect.element(sidebar).not.toBeVisible();
      await quietPeriod();
      await expect.element(menuButton).toHaveFocus();
    });

    it("引き出したサイドバーのカテゴリのボタンを選んでいて、画面が古くなったら、今の画面の項目を選ぶ(止めたボタンからは選択が落ち、更新するよう伝える知らせも、後ろの止めた側にあるため)", async () => {
      fakeCategories.list = [category("c1", "買い物")];
      fakeRoute.current = categoryRoute("c1");
      await show();
      await menuButton.click();
      const current = page.getByRole("link", { name: "買い物" });
      // 引き出して見えるようになる(今の画面の項目が選ばれる)のを待ってから、カテゴリのボタンに移る
      await expect.element(current).toHaveFocus();
      const rename = page.getByRole("button", { name: "「買い物」の名前を変更" });
      (rename.element() as HTMLButtonElement).focus();
      await expect.element(rename).toHaveFocus();
      fakeSyncStatus.outdated = true;
      await quietPeriod();
      await expect.element(current).toHaveFocus();
    });

    it("今の画面の項目がサイドバーにないとき(ないカテゴリ)は、最初の項目を選ぶ", async () => {
      fakeRoute.current = categoryRoute("missing");
      await show();
      await menuButton.click();
      await expect.element(page.getByRole("link", { name: "全てのメモ" })).toHaveFocus();
    });

    it("引き出したまま広い画面にしたら、中身を操作できるようにする(横に並べたサイドバーは、中身を隠さないため)", async () => {
      await show();
      await menuButton.click();
      await expect.poll(() => isInert(content.element())).toBe(true);
      await setViewport(WIDE);
      await expect.poll(() => isInert(content.element())).toBe(false);
    });

    it("引き出している間は、後ろの中身を操作できず、上の列は操作できる(同じボタンで閉じられるように)", async () => {
      await show();
      expect(isInert(content.element())).toBe(false);
      await menuButton.click();
      await expect.poll(() => isInert(content.element())).toBe(true);
      expect(isInert(menuButton.element())).toBe(false);
      expect(isInert(action.element())).toBe(false);
      await menuButton.click();
      await expect.poll(() => isInert(content.element())).toBe(false);
    });

    it.each([
      ["Esc", () => userEvent.keyboard("{Escape}")],
      ["メニューのボタン", () => menuButton.click()],
      ["外を押す", () => overlay().click({ position: { x: 380, y: 400 } })],
      ["画面を選ぶ", () => page.getByRole("link", { name: "ゴミ箱" }).click()],
    ])("%sで閉じたら、選んでいる場所をメニューのボタンに戻す", async (_, close) => {
      await show();
      await menuButton.click();
      await expect.element(page.getByRole("link", { name: "全てのメモ" })).toHaveFocus();
      await close();
      await expect.element(sidebar).not.toBeVisible();
      await expect.element(menuButton).toHaveFocus();
    });

    it("外を押して閉じた後に、見えないチェックボックスが選ばれても(Safari の順)、メニューのボタンに戻す", async () => {
      await show();
      await menuButton.click();
      await expect.element(page.getByRole("link", { name: "全てのメモ" })).toHaveFocus();
      await overlay().click({ position: { x: 380, y: 400 } });
      await expect.element(menuButton).toHaveFocus();
      // Safari は、閉じる処理が済んだ後に、押した幕のチェックボックスを選ぶ
      document.getElementById("sidebar")!.focus();
      await expect.element(menuButton).toHaveFocus();
    });

    it("見えるようになる前に閉じたら、後でサイドバーが見えても(広い画面にした等)、その中を選ばない", async () => {
      // 引き出す動き(0.3秒)が終わる前に閉じるため、等倍で動かす
      await normalSpeedAnimations();
      await show();
      await menuButton.click();
      await userEvent.keyboard("{Escape}");
      await setViewport(WIDE);
      await expect.element(sidebar).toBeVisible();
      await animationsDone(column());
      await quietPeriod();
      expect(sidebar.element().contains(document.activeElement)).toBe(false);
    });

    it("確かめの画面の Esc では、確かめの画面だけを閉じ、サイドバーは閉じない", async () => {
      fakeCategories.list = [category("c1", "買い物")];
      await show();
      await menuButton.click();
      await page.getByRole("button", { name: "「買い物」を削除" }).click();
      await expect.element(page.getByRole("dialog")).toBeVisible();
      await userEvent.keyboard("{Escape}");
      await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
      await expectStillOpen();
    });

    it("上の列のメニュー(popover)の Esc では、メニューだけを閉じ、サイドバーは閉じない", async () => {
      await render(AppShell, {
        actions: createRawSnippet(() => ({
          render: () =>
            '<div><button popovertarget="menu">設定</button><div id="menu" popover>メニュー</div></div>',
        })),
        children: createRawSnippet(() => ({ render: () => "<p>画面の中身</p>" })),
      });
      await menuButton.click();
      await page.getByRole("button", { name: "設定" }).click();
      const menu = document.getElementById("menu")!;
      await expect.poll(() => menu.matches(":popover-open")).toBe(true);
      await userEvent.keyboard("{Escape}");
      await expect.poll(() => menu.matches(":popover-open")).toBe(false);
      await expectStillOpen();
    });

    it("名前の入力欄の Esc では、名前の変更だけをやめ、サイドバーは閉じない", async () => {
      fakeCategories.list = [category("c1", "買い物")];
      await show();
      await menuButton.click();
      await page.getByRole("button", { name: "「買い物」の名前を変更" }).click();
      await expect.element(page.getByRole("textbox")).toHaveFocus();
      await userEvent.keyboard("{Escape}");
      await expect.element(page.getByRole("textbox")).not.toBeInTheDocument();
      await expectStillOpen();
    });

    it("引き出しの仕組みの、見えないチェックボックスは、Tab で止まらず、読み上げにも出さない", async () => {
      await show();
      await expect.element(page.getByRole("checkbox")).not.toBeInTheDocument();
      menuButton.element().focus();
      for (let i = 0; i < 10; i++) {
        await userEvent.tab();
        expect(document.activeElement).not.toBeInstanceOf(HTMLInputElement);
      }
    });
  });

  it("広い画面で閉じていても、閉じて始める(広い画面の状態は使わない)", async () => {
    saveSidebarOpen(false);
    await show();
    await expect.element(sidebar).not.toBeVisible();
  });
});

describe("広い画面", () => {
  beforeEach(async () => {
    await setViewport(WIDE);
  });

  it("メニューのボタンは、サイドバーのすぐ上にある(押す所と開く所を離さない)", async () => {
    await show();
    await expect.element(sidebar).toBeVisible();
    const button = menuButton.element().getBoundingClientRect();
    const side = sidebar.element().getBoundingClientRect();
    expect(button.left).toBeGreaterThanOrEqual(side.left);
    expect(button.right).toBeLessThanOrEqual(side.right);
    expect(button.bottom).toBeLessThanOrEqual(side.top);
  });

  it("サイドバーのカテゴリのボタンを選んでいて、画面が古くなっても、今の画面の項目は選ばない(更新するよう伝える知らせを選べるため。SyncStatus が選ぶ)", async () => {
    // 選び直すのは、ここでは描かない SyncStatus のため
    allowFocusLoss();
    fakeCategories.list = [category("c1", "買い物")];
    fakeRoute.current = categoryRoute("c1");
    await show();
    const rename = page.getByRole("button", { name: "「買い物」の名前を変更" });
    (rename.element() as HTMLButtonElement).focus();
    await expect.element(rename).toHaveFocus();
    fakeSyncStatus.outdated = true;
    await quietPeriod();
    await expect.element(page.getByRole("link", { name: "買い物" })).not.toHaveFocus();
  });

  it("Tab では、左に並べたサイドバーを、中身より先にたどる(見た目の順と同じ)", async () => {
    await render(AppShell, {
      actions: createRawSnippet(() => ({ render: () => "<span>右の部品</span>" })),
      children: createRawSnippet(() => ({ render: () => "<button>中身のボタン</button>" })),
    });
    (menuButton.element() as HTMLButtonElement).focus();
    await userEvent.tab();
    await expect.element(page.getByRole("link", { name: "全てのメモ" })).toHaveFocus();
  });

  it("上の列の高さを、ページの上で隠れる高さにする(選んだ所を、上の列の裏に止めないように)", async () => {
    await show();
    await expect
      .poll(() => getComputedStyle(document.documentElement).scrollPaddingTop)
      .toBe(`${header.element().getBoundingClientRect().height}px`);
  });

  it("サイドバーは開いて始め、中身と横に並べる", async () => {
    await show();
    await expect.element(sidebar).toBeVisible();
    await expect.element(content).toBeVisible();
    await expect.element(menuButton).toHaveAttribute("aria-expanded", "true");
  });

  it("メニューで閉じるとすっかり隠し、閉じたことを覚える。開き直すと忘れる", async () => {
    await show();
    await menuButton.click();
    await expect.element(sidebar).not.toBeVisible();
    await expect.element(menuButton).toHaveAttribute("aria-expanded", "false");
    // どう覚えるかは sidebar-open のテストで確かめている
    expect(readSidebarOpen()).toBe(false);
    await menuButton.click();
    await expect.element(sidebar).toBeVisible();
    expect(readSidebarOpen()).toBe(true);
  });

  // 要素で動いているもの(変わっている CSS の名前・かける時間・始めるまでの待ち・動き方)
  function moving(element: Element) {
    return element.getAnimations().map((a) => {
      const { duration, delay, easing } = a.effect!.getTiming();
      return [(a as CSSTransition).transitionProperty, duration, delay, easing];
    });
  }

  it("開け閉めは、狭い画面の引き出しと同じく0.3秒で滑らせ、中身も一緒にずれる", async () => {
    await normalSpeedAnimations();
    await show();
    const side = column();
    const before = content.element().getBoundingClientRect().left;
    for (const open of [false, true]) {
      await startSlide();
      // 途中: サイドバーの列の幅と、サイドバーのずれが、同時に始まり(待ちなし)、0.3秒かけて、終わりをゆるめて変わっている
      // (同時でないと、サイドバーの右の端が列の端とずれる)
      expect(moving(side)).toContainEqual(["width", 300, 0, "ease-out"]);
      expect(moving(sidebar.element())).toContainEqual(["translate", 300, 0, "ease-out"]);
      await animationsDone(column());
      // 終わり: 閉じたら幅0で見えず、中身は左へずれる。開いたらサイドバーと同じ幅で、中身は元の位置
      expect(side.getBoundingClientRect().width).toBe(
        open ? sidebar.element().getBoundingClientRect().width : 0,
      );
      expect(getComputedStyle(side).visibility).toBe(open ? "visible" : "hidden");
      const left = content.element().getBoundingClientRect().left;
      if (open) expect(left).toBe(before);
      else expect(left).toBeLessThan(before);
    }
  });

  it("閉じている途中も、暗い幕を出さない(狭い画面の引き出しの幕。閉じた一瞬に中身が暗くなり、光ったように見えたため)", async () => {
    await show();
    await menuButton.click();
    expect(getComputedStyle(overlay().element()).backgroundColor).toBe(cssColor("transparent"));
  });

  describe("カテゴリが多く、サイドバーに収まらないとき", () => {
    const many = Array.from({ length: 40 }, (_, i) => category(`c${i}`, `カテゴリ${i}`));
    const boxOf = (name: string) =>
      page.getByRole("link", { name, exact: true }).element().getBoundingClientRect();
    // サイドバーの、行が見える範囲に、行がすっかり入っているか
    const isShown = (name: string) =>
      boxOf(name).top >= header.element().getBoundingClientRect().bottom &&
      boxOf(name).bottom <= innerHeight;

    it("開いたカテゴリの行を、カテゴリを読み終えたら、下の端に見える所まで出す(読み込み直したとき)。ページは動かさない", async () => {
      fakeRoute.current = categoryRoute("c35");
      await show("3000px");
      fakeCategories.list = many;
      await expect.element(page.getByRole("link", { name: "カテゴリ35" })).toBeInTheDocument();
      await expect.poll(() => boxOf("カテゴリ35").bottom).toBeCloseTo(innerHeight, 0);
      expect(scrollY).toBe(0);
      // 最初の Tab は、ふだんどおり「メモへ移動」を選ぶ
      await userEvent.tab();
      await expect.element(page.getByRole("link", { name: "メモへ移動" })).toHaveFocus();
    });

    it("同じ画面のまま履歴が戻っても(大きく見る画面を閉じた等)、動かさない", async () => {
      fakeCategories.list = many;
      fakeRoute.current = categoryRoute("c35");
      await show();
      await expect.poll(() => isShown("カテゴリ35")).toBe(true);
      column().scrollTop = 0;
      fakeRoute.current = categoryRoute("c35");
      await quietPeriod();
      expect(column().scrollTop).toBe(0);
    });

    it("ゴミ箱の行も、カテゴリを読み終えてから見える所に出す(読み込み直したとき)", async () => {
      fakeCategories.loaded = false;
      fakeRoute.current = TRASH;
      await show();
      await expect.element(page.getByRole("link", { name: "ゴミ箱" })).toBeInTheDocument();
      Object.assign(fakeCategories, { list: many, loaded: true });
      await expect.element(page.getByRole("link", { name: "カテゴリ35" })).toBeInTheDocument();
      await expect.poll(() => isShown("ゴミ箱")).toBe(true);
    });

    // 見ているカテゴリが消えて、全てのメモに移る(ほかの端末で消された等)
    const leaveDeleted = () => {
      fakeCategories.list = many.filter(({ id }) => id !== "c35");
      fakeRoute.current = ALL;
    };

    it("ほかの行の名前を書いている間に画面が移っても、書いている欄が見えなくなるようには動かさない", async () => {
      fakeCategories.list = many;
      fakeRoute.current = categoryRoute("c35");
      await show();
      await expect.poll(() => isShown("カテゴリ35")).toBe(true);
      await userEvent.click(page.getByRole("button", { name: "「カテゴリ33」の名前を変更" }), {
        force: true,
      });
      const field = page.getByRole("textbox", { name: /^カテゴリの名前/ });
      await expect.element(field).toHaveFocus();
      const before = column().scrollTop;
      leaveDeleted();
      await expect.element(title).toHaveTextContent("全てのメモ");
      await quietPeriod();
      expect(column().scrollTop).toBe(before);
    });

    it("狭い画面で開いてから、広い画面にしたときも出す", async () => {
      await setViewport(NARROW);
      fakeCategories.list = many;
      fakeRoute.current = categoryRoute("c35");
      await show();
      await setViewport(WIDE);
      await expect.poll(() => isShown("カテゴリ35")).toBe(true);
    });

    it("上に隠れた行に移ったら、上の端に見える所まで動かす", async () => {
      fakeCategories.list = many;
      fakeRoute.current = categoryRoute("c35");
      await show();
      await expect.poll(() => isShown("カテゴリ35")).toBe(true);
      expect(isShown("カテゴリ10")).toBe(false);
      fakeRoute.current = categoryRoute("c10");
      const headerBottom = header.element().getBoundingClientRect().bottom;
      await expect.poll(() => boxOf("カテゴリ10").top).toBeCloseTo(headerBottom, 0);
    });

    it("見えていないカテゴリに移ったら(戻る等)、その行を見える所に出す。見えている行に移っても、動かさない", async () => {
      fakeCategories.list = many;
      await show();
      expect(isShown("カテゴリ35")).toBe(false);
      fakeRoute.current = categoryRoute("c35");
      await expect.poll(() => isShown("カテゴリ35")).toBe(true);
      const before = boxOf("カテゴリ35").top;
      fakeRoute.current = categoryRoute("c33");
      await expect
        .element(page.getByRole("link", { name: "カテゴリ33" }))
        .toHaveAttribute("aria-current", "page");
      expect(boxOf("カテゴリ35").top).toBe(before);
    });

    it("今のカテゴリの名前がほかで変わっても、サイドバーを動かさない(見ている所・名前を書いている欄がずれないように)", async () => {
      fakeCategories.list = many;
      await show();
      fakeRoute.current = categoryRoute("c35");
      await expect.poll(() => isShown("カテゴリ35")).toBe(true);
      column().scrollTop = 0;
      fakeCategories.list = many.map((item) =>
        item.id === "c35" ? { ...item, name: "新しい名前" } : item,
      );
      await expect.element(title).toHaveTextContent("新しい名前");
      await quietPeriod();
      expect(column().scrollTop).toBe(0);
    });
  });

  it("閉じても、サイドバーの幅は変えない(列と一緒に縮むと、滑って隠れずに、中の文字が折り返しながらつぶれるため)", async () => {
    await show();
    const width = () => sidebar.element().getBoundingClientRect().width;
    const open = width();
    await menuButton.click();
    await animationsDone(column());
    expect(column().getBoundingClientRect().width).toBe(0);
    expect(width()).toBe(open);
  });

  it("閉じたら、サイドバーの中は Tab で選べない", async () => {
    await show();
    await menuButton.click();
    await animationsDone(column());
    // 上の列から、ページの終わりまで Tab で進む(開いていれば、上の列の次に中身、その次にサイドバーに着く)
    menuButton.element().focus();
    for (let i = 0; i < 10; i++) {
      await userEvent.tab();
      expect(sidebar.element().contains(document.activeElement)).toBe(false);
    }
  });

  it("動きを減らす設定では、滑らせずにすぐ開け閉めする", async () => {
    await emulateMedia([{ name: "prefers-reduced-motion", value: "reduce" }]);
    await show();
    await menuButton.click();
    expect(column().getAnimations({ subtree: true })).toEqual([]);
    expect(noticesArea().getAnimations()).toEqual([]);
    expect(getComputedStyle(column()).visibility).toBe("hidden");
  });

  it("閉じたことを覚えていたら、閉じて始める", async () => {
    saveSidebarOpen(false);
    await show();
    await expect.element(sidebar).not.toBeVisible();
  });
});
