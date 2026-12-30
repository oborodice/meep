import { createRawSnippet, flushSync, mount, unmount } from "svelte";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import IncrementalList, { STEP } from "./IncrementalList.svelte";
import { reserveTop } from "../focus/scroll-padding";
import { startScreen } from "../nav/kept-place";
import { rowInUse } from "./rows-in-view";
import { allowFocusLoss } from "../../test/focus-guard";
import { nextFrame } from "../../test/frame";
import { startComposing } from "../../test/ime";
import {
  scrollPageTo,
  scrollToBottom,
  spaceAbove,
  withoutScrollAnchoring,
} from "../../test/scroll";
import { fakeTouchPointer } from "../../test/touch";
import { DEFAULT_SIZE, setViewport } from "../../test/viewport";
import { quietPeriod } from "../../test/wait";

// マウスが主の端末(PC)か。スマホのふりをするときだけ差し替える(fakeTouchPointer)
vi.mock("../focus/pointer", { spy: true });

type Entry = { id: string; label: string };

// 120件(STEP の2倍と少し)。番号を名前に入れる
const many: Entry[] = Array.from({ length: STEP * 2 + 20 }, (_, i) => ({
  id: `e${i}`,
  label: `項目${i}`,
}));
// カードの代わり(カードくらいの高さにし、出した分が画面に収まらないようにする)
const item = createRawSnippet((entry: () => Entry) => ({
  render: () => `<p style="height: 60px">${entry().label}</p>`,
}));

const items = page.getByRole("listitem");
const count = () => document.querySelectorAll("li").length;

// 見ていた所は履歴に残るため、次のテストに持ち越さない
beforeEach(() => {
  history.replaceState(null, "");
});

function show(list: Entry[]) {
  return render(IncrementalList<Entry>, { items: list, item });
}

// 長い一覧。奥のカードから見せると、上にも下にも出していないものがある
const long: Entry[] = Array.from({ length: STEP * 6 }, (_, i) => ({
  id: `e${i}`,
  label: `項目${i}`,
}));
const rowOf = (label: string) =>
  [...document.querySelectorAll("li")].find((row) => row.textContent === label);
const topOf = (label: string) => rowOf(label)!.getBoundingClientRect().top;
const firstRow = () => document.querySelector("li")?.textContent;

// 履歴に place が残っている状態で、画面を開く
function showAt(
  place: { id: string; index: number; top: number },
  list = long,
  target: HTMLElement = document.body,
) {
  onTestFinished(() => {
    history.replaceState(null, "");
    window.scrollTo(0, 0);
  });
  startScreen();
  history.replaceState({ place }, "");
  return render(IncrementalList<Entry>, { target, props: { items: list, item, arrivals: 0 } });
}

it(`最初は、上から ${STEP} 件だけ出す`, async () => {
  await show(many);
  await expect.element(items.nth(STEP - 1)).toHaveTextContent(`項目${STEP - 1}`);
  expect(count()).toBe(STEP);
});

it(`下までスクロールすると、次の ${STEP} 件を足す`, async () => {
  await show(many);
  await expect.poll(count).toBe(STEP);
  scrollToBottom();
  await expect.poll(count).toBe(STEP * 2);
  await expect.element(items.nth(STEP * 2 - 1)).toHaveTextContent(`項目${STEP * 2 - 1}`);
  scrollToBottom();
  await expect.poll(count).toBe(many.length);
});

// 全部出した後も見張っていると、下の端で足した件数だけが増え続け、後で並べるものが増えたとき一度に多く出る
it("全部出したら、それ以上は足さない(後で並べるものが増えても、出す件数は増えていない)", async () => {
  const { rerender } = await show(many);
  for (const expected of [STEP * 2, many.length]) {
    scrollToBottom();
    await expect.poll(count).toBe(expected);
  }
  // 下の端にいる間、見張りが残っていれば足し続ける。その時間を置く
  scrollToBottom();
  await quietPeriod();
  scrollPageTo(0);
  const more = Array.from({ length: STEP * 6 }, (_, i) => ({ id: `m${i}`, label: `項目${i}` }));
  await rerender({ items: more });
  await expect.element(items.nth(0)).toHaveTextContent("項目0");
  expect(count()).toBe(STEP * 3);
});

it(`何度足しても、1回に足すのは ${STEP} 件ずつ(足し終えた見張りを残さない)`, async () => {
  const longer = Array.from({ length: STEP * 4 }, (_, i) => ({ id: `l${i}`, label: `項目${i}` }));
  await show(longer);
  await expect.poll(count).toBe(STEP);
  for (const expected of [STEP * 2, STEP * 3, STEP * 4]) {
    scrollToBottom();
    await expect.poll(count).toBe(expected);
  }
});

it("一番下に着く前(残り1画面分を切ったところ)で足す(続きを待たずに読み進められるように)", async () => {
  await show(many);
  await expect.poll(count).toBe(STEP);
  // 出した分の下の端が、画面の下の端から半画面分だけ下にある所までスクロールする
  const list = page.getByRole("list").element();
  const bottom = list.getBoundingClientRect().bottom + window.scrollY;
  scrollPageTo(bottom - window.innerHeight * 1.5);
  expect(list.getBoundingClientRect().bottom).toBeGreaterThan(window.innerHeight);
  await expect.poll(count).toBe(STEP * 2);
});

it(`${STEP} 件以下なら、全部出す`, async () => {
  await show(many.slice(0, STEP));
  await expect.poll(count).toBe(STEP);
});

it("画面が縦に長く、出した分が画面に収まるうちは、スクロールしなくても続けて足す", async () => {
  await setViewport({ ...DEFAULT_SIZE, height: 20000 });
  await show(many);
  await expect.poll(count).toBe(many.length);
});

it("ここで書いて、並べるものが増えても、出している件数はそのまま", async () => {
  const { rerender } = await show(many);
  scrollToBottom();
  await expect.poll(count).toBe(STEP * 2);
  scrollPageTo(0);
  await rerender({ items: [{ id: "new", label: "新しい項目" }, ...many] });
  await expect.element(items.nth(0)).toHaveTextContent("新しい項目");
  expect(count()).toBe(STEP * 2);
});

it("並べるものが変わっても、同じ項目の要素はそのまま使う(書いている途中のカードを、作り直さない)", async () => {
  const { rerender } = await show(many.slice(0, 3));
  await expect.element(items.nth(0)).toHaveTextContent("項目0");
  const first = items.nth(0).element();
  await rerender({ items: [{ id: "new", label: "新しい項目" }, ...many.slice(0, 3)] });
  await expect.element(items.nth(0)).toHaveTextContent("新しい項目");
  expect(items.nth(1).element()).toBe(first);
});

it("行は、プログラムからは選べ、Tab ではたどらない(行の中だけをたどる)", async () => {
  const button = createRawSnippet((entry: () => Entry) => ({
    render: () => `<button>${entry().label}</button>`,
  }));
  await render(IncrementalList<Entry>, { items: many.slice(0, 2), item: button });
  const first = items.nth(0).element() as HTMLElement;
  first.focus();
  expect(document.activeElement).toBe(first);
  await userEvent.tab();
  await expect.element(page.getByRole("button", { name: "項目0" })).toHaveFocus();
  await userEvent.tab();
  await expect.element(page.getByRole("button", { name: "項目1" })).toHaveFocus();
});

describe("前に見ていた所から見せる(戻る・進む・読み込み直し)", () => {
  const DEEP = STEP * 4;
  const TOP = 130;

  it(`そのカードを、画面の同じ高さに出す。並べるのは、前後の ${STEP} 件だけ(奥にいても、開くのが遅くならないように)`, async () => {
    await showAt({ id: `e${DEEP}`, index: DEEP, top: TOP });
    expect(topOf(`項目${DEEP}`)).toBeCloseTo(TOP, 0);
    expect(count()).toBe(STEP);
  });

  it("離れている間に上に増えていても、番号ではなく、同じカードから見せる", async () => {
    await showAt({ id: `e${DEEP}`, index: DEEP - 3, top: TOP });
    expect(topOf(`項目${DEEP}`)).toBeCloseTo(TOP, 0);
  });

  it("そのカードがもうなければ、今その番号にあるカードから見せる", async () => {
    await showAt({ id: "gone", index: DEEP, top: TOP });
    expect(topOf(`項目${DEEP}`)).toBeCloseTo(TOP, 0);
  });

  it("その番号まで残っていなければ、最後のカードを見せる", async () => {
    await showAt({ id: "gone", index: DEEP, top: TOP }, long.slice(0, STEP));
    const last = topOf(`項目${STEP - 1}`)!;
    expect(last).toBeGreaterThan(0);
    expect(last).toBeLessThan(window.innerHeight);
  });

  for (const anchoring of [true, false]) {
    it(`上へ戻ると、続きを足し、見ているカードは動かない(ブラウザが位置を${anchoring ? "合わせる" : "合わせない"}とき)`, async () => {
      if (!anchoring) withoutScrollAnchoring();
      await showAt({ id: `e${DEEP}`, index: DEEP, top: TOP });
      const before = firstRow();
      // 上の端まで半画面の所まで戻る
      scrollPageTo(window.innerHeight / 2);
      const seen = `項目${DEEP - STEP / 2 + 8}`;
      const top = topOf(seen);
      expect(top).toBeGreaterThan(0);
      await expect.poll(firstRow).not.toBe(before);
      expect(count()).toBe(STEP * 2);
      expect(topOf(seen)).toBeCloseTo(top!, 0);
    });
  }

  // ページの頭に足し、テストの終わりに外す
  function prepend<E extends HTMLElement>(element: E): E {
    document.body.prepend(element);
    onTestFinished(() => element.remove());
    return element;
  }
  const addMain = () => prepend(document.createElement("main"));
  // ページの見出し(選べる)
  const addHeading = () =>
    prepend(Object.assign(document.createElement("h1"), { tabIndex: -1, textContent: "見出し" }));

  // 一覧の上に書く欄があるときのように、一覧の上の端を、画面の頭より下にする
  const spaceOverList = () => spaceAbove(0.2);

  it("ページの頭まで一度に戻ると、間を足さずに、一番上のものを出す", async () => {
    spaceOverList();
    await showAt({ id: `e${DEEP}`, index: DEEP, top: TOP });
    scrollPageTo(0);
    await expect.poll(firstRow).toBe("項目0");
    expect(count()).toBe(STEP);
  });

  it("行の中を選んだまま、ページの頭まで一度に戻っても、一番上のものを出し、選択は見出しに移す", async () => {
    const heading = addHeading();
    const main = addMain();
    spaceOverList();
    fakeTouchPointer();
    await showAt({ id: `e${DEEP}`, index: DEEP, top: TOP }, long, main);
    rowOf(`項目${DEEP}`)!.focus();
    scrollPageTo(0);
    await expect.poll(firstRow).toBe("項目0");
    expect(document.activeElement).toBe(heading);
    expect(window.scrollY).toBe(0);
  });

  it("出していた一番上の行を選んで頭まで戻ると、新しく一番上になった行を選ぶ(「メモへ移動」)", async () => {
    addHeading();
    const main = addMain();
    // 選ぶのを行にするため(PC では、入力欄を選ぶ)
    fakeTouchPointer();
    spaceOverList();
    await showAt({ id: `e${DEEP}`, index: DEEP, top: TOP }, long, main);
    document.querySelector("li")!.focus();
    scrollPageTo(0);
    await expect.poll(() => document.activeElement?.textContent).toBe("項目0");
  });

  it("画像を縮めている途中のカードがあれば、頭まで一度に戻っても、消さない", async () => {
    spaceOverList();
    await showAt({ id: `e${DEEP}`, index: DEEP, top: TOP });
    const row = rowOf(`項目${DEEP}`)!;
    row.firstElementChild!.setAttribute("data-resizing", "true");
    scrollPageTo(0);
    await expect.poll(firstRow).toBe("項目0");
    expect(row.isConnected).toBe(true);
  });

  for (const [what, change] of [
    ["まとめて消えて", (list: Entry[]) => list.slice(STEP)],
    [
      "まとめて増えて",
      (list: Entry[]) => [
        ...Array.from({ length: STEP }, (_, i) => ({ id: `new${i}`, label: `新${i}` })),
        ...list,
      ],
    ],
  ] as const) {
    it(`上のものが${what}も、選んでいる行は消えず、選んだまま`, async () => {
      const { rerender } = await showAt({ id: `e${DEEP}`, index: DEEP, top: TOP });
      const row = rowOf(`項目${DEEP}`)!;
      row.focus();
      await rerender({ items: change(long) });
      expect(document.activeElement).toBe(row);
      // 選んでいなくても、見ている行は残る
      row.blur();
      await rerender({ items: long });
      expect(row.isConnected).toBe(true);
    });
  }

  it("出しているうちの上の方まで消えても、残りは消えず、出している件数も減らない", async () => {
    const { rerender } = await showAt({ id: `e${DEEP}`, index: DEEP, top: TOP });
    const row = rowOf(`項目${DEEP}`)!;
    await rerender({ items: long.slice(DEEP - STEP / 2 + 5) });
    expect(row.isConnected).toBe(true);
    expect(count()).toBe(STEP);
  });

  // キーを打ったことだけを伝え、ページは動かさない。本物のキーだと、ブラウザが少しずつ動かして戻すのが次のテストまで続き、
  // そこで頭に着くと、一番上のものに替わる
  function sendKey(target: Element, init: KeyboardEventInit) {
    target.dispatchEvent(new KeyboardEvent("keydown", { ...init, bubbles: true }));
    flushSync();
  }

  // 動きを付けて頭へ戻るスクロールの途中で、上に足すと、そこで止まる
  for (const [name, key] of [
    ["Home", "{Home}"],
    ["Cmd+↑", "{Meta>}{ArrowUp}{/Meta}"],
  ] as const) {
    it(`${name} では、先に一番上のものを出す。欄の中では、カーソルのキーのため、出さない`, async () => {
      spaceOverList();
      addHeading();
      const field = prepend(document.createElement("textarea"));
      await showAt({ id: `e${DEEP}`, index: DEEP, top: TOP });
      const before = firstRow();
      field.focus({ preventScroll: true });
      sendKey(field, {
        key: key === "{Home}" ? "Home" : "ArrowUp",
        metaKey: key !== "{Home}",
      });
      expect(firstRow()).toBe(before);
      rowOf(`項目${DEEP}`)!.focus();
      field.remove();
      await userEvent.keyboard(key);
      expect(firstRow()).toBe("項目0");
      // 途中の所に一瞬でも止まると、下の印が近づいて、次を足し始める
      await nextFrame();
      expect(window.scrollY).toBe(0);
      expect(count()).toBe(STEP);
    });
  }

  it("頭から見せた一覧の Home では、出した分を減らさない(選んでいる行が消えないように)", async () => {
    await show(long);
    scrollToBottom();
    await expect.poll(count).toBe(STEP * 2);
    const row = rowOf(`項目${STEP + 5}`)!;
    row.focus();
    sendKey(row, { key: "Home" });
    expect(count()).toBe(STEP * 2);
  });

  // ページを動かさないキー・所。tag は、選んでいる物を入れる囲みか、欄
  for (const [name, key, tag] of [
    ["↑ だけ", "ArrowUp", "div"],
    ["サイドバーでの Home", "Home", "nav"],
    ["重ねて出した画面での Home", "Home", "dialog"],
    ["欄での Home", "Home", "input"],
    ["選ぶ欄での Home", "Home", "select"],
  ] as const) {
    it(`${name}では、一番上のものに替えない`, async () => {
      const place = prepend(document.createElement(tag));
      if (place instanceof HTMLDialogElement) place.show();
      place.tabIndex = -1;
      await showAt({ id: `e${DEEP}`, index: DEEP, top: TOP });
      place.focus({ preventScroll: true });
      sendKey(place, { key });
      expect(firstRow()).not.toBe("項目0");
      // 替えなかったのが、キーが届かなかったためではないこと
      sendKey(document.body, { key: "Home" });
      expect(firstRow()).toBe("項目0");
    });
  }

  it("一覧を隠している間(サインイン画面)の Home では、見ている所のまま", async () => {
    const main = addMain();
    await showAt({ id: `e${DEEP}`, index: DEEP, top: TOP }, long, main);
    main.hidden = true;
    const before = firstRow();
    await userEvent.keyboard("{Home}");
    expect(firstRow()).toBe(before);
  });

  it("止めているだけで見えている間(画面が古い)は、Home で一番上のものを出す", async () => {
    spaceOverList();
    const main = addMain();
    await showAt({ id: `e${DEEP}`, index: DEEP, top: TOP }, long, main);
    main.inert = true;
    await userEvent.keyboard("{Home}");
    expect(firstRow()).toBe("項目0");
  });

  it("縦に長い画面でも、同じ高さに出す(下に出した分では足りないとき)", async () => {
    await setViewport({ ...DEFAULT_SIZE, height: 3400 });
    const i = STEP * 2;
    await showAt({ id: `e${i}`, index: i, top: TOP });
    expect(topOf(`項目${i}`)).toBeCloseTo(TOP, 0);
  });

  it("出していた一番上の行に書いていて頭まで戻ったら、書く欄ではなく、見出しを選ぶ", async () => {
    const heading = addHeading();
    const main = addMain();
    const field = document.createElement("textarea");
    main.append(field);
    onTestFinished(() => history.replaceState(null, ""));
    startScreen();
    history.replaceState({ place: { id: `e${DEEP}`, index: DEEP, top: TOP } }, "");
    const writable = createRawSnippet(() => ({
      render: () => `<textarea style="height: 60px"></textarea>`,
    }));
    await render(IncrementalList<Entry>, { target: main, props: { items: long, item: writable } });
    main.querySelector<HTMLElement>("li textarea")!.focus({ preventScroll: true });
    scrollPageTo(0);
    await expect.poll(() => document.activeElement).toBe(heading);
    await nextFrame();
    expect(document.activeElement).toBe(heading);
  });

  it("頭まで一度に戻ったとき、一覧の外を選んでいれば、そのまま", async () => {
    spaceOverList();
    addHeading();
    const field = prepend(document.createElement("textarea"));
    await showAt({ id: `e${DEEP}`, index: DEEP, top: TOP });
    field.focus({ preventScroll: true });
    scrollPageTo(0);
    await expect.poll(firstRow).toBe("項目0");
    expect(document.activeElement).toBe(field);
  });

  it("行の欄で変換している途中に頭まで戻っても、その欄の所まで引き戻されない", async () => {
    spaceOverList();
    addHeading();
    onTestFinished(() => history.replaceState(null, ""));
    startScreen();
    history.replaceState({ place: { id: `e${DEEP}`, index: DEEP, top: TOP } }, "");
    const field = createRawSnippet((entry: () => Entry) => ({
      render: () => `<textarea style="height: 60px" aria-label="${entry().label}"></textarea>`,
    }));
    await render(IncrementalList<Entry>, { items: long, item: field });
    const input = page.getByRole("textbox", { name: `項目${DEEP}`, exact: true });
    (input.element() as HTMLElement).focus();
    await startComposing("にほん");
    scrollPageTo(0);
    // 引き戻されても、すぐ頭に戻ることがあるため、途中の位置を全て見る
    const seen: number[] = [];
    const watch = () => seen.push(window.scrollY);
    addEventListener("scroll", watch);
    onTestFinished(() => removeEventListener("scroll", watch));
    await expect.element(page.getByRole("textbox", { name: "項目0", exact: true })).toBeVisible();
    await nextFrame();
    expect(Math.max(0, ...seen)).toBe(0);
  });

  it("上へ少しずつ戻ると、一番上のものまで続けて出る", async () => {
    await showAt({ id: `e${DEEP}`, index: DEEP, top: TOP });
    for (const next of [DEEP - 75, DEEP - 125, DEEP - 175, 0]) {
      scrollPageTo(window.innerHeight / 2);
      await expect.poll(firstRow).toBe(`項目${next}`);
    }
  });

  it("下へ進むと、続きを最後まで足す", async () => {
    await showAt({ id: `e${DEEP}`, index: DEEP, top: TOP });
    scrollToBottom();
    await expect.poll(count).toBe(STEP * 2);
    scrollToBottom();
    await expect.poll(() => rowOf(`項目${long.length - 1}`)).toBeDefined();
  });

  it("出しているうちの一番上のものだけが消えたら、代わりを上に足さない(足した高さの分だけ動くため)", async () => {
    const { rerender } = await showAt({ id: `e${DEEP}`, index: DEEP, top: TOP });
    const start = DEEP - STEP / 2;
    await rerender({ items: long.toSpliced(start, 1) });
    expect(firstRow()).toBe(`項目${start + 1}`);
  });

  it("続きを足した後に上のものがまとめて消えても、出している件数は減らない", async () => {
    const { rerender } = await showAt({ id: `e${DEEP}`, index: DEEP, top: TOP });
    scrollPageTo(window.innerHeight / 2);
    await expect.poll(count).toBe(STEP * 2);
    await rerender({ items: long.slice(STEP) });
    expect(count()).toBe(STEP * 2);
  });

  it("上に足した分がまだ画面に近ければ、続けて足す", async () => {
    // 1画面分が、1回に足す分(1枚60px)より長い
    await setViewport({ ...DEFAULT_SIZE, height: STEP * 100 });
    await showAt({ id: `e${DEEP}`, index: DEEP, top: TOP });
    await expect.poll(firstRow).toBe(`項目${DEEP - STEP / 2 - STEP * 2}`);
  });

  it("頭から見せた一覧で、下に足した後に頭へ戻っても、出した分を減らさない", async () => {
    spaceOverList();
    await show(long);
    scrollToBottom();
    await expect.poll(count).toBe(STEP * 2);
    scrollPageTo(0);
    await quietPeriod();
    expect(count()).toBe(STEP * 2);
  });

  it("全文を出して読み進めていたカードは、折りたたまれて短くなっていても、上の列の下に、頭から見せる", async () => {
    onTestFinished(reserveTop(56));
    await showAt({ id: `e${DEEP}`, index: DEEP, top: -1400 });
    expect(topOf(`項目${DEEP}`)).toBeCloseTo(56, 0);
  });

  it("折りたたんだ下の端が、上の列の裏に隠れるだけでも、頭から見せる", async () => {
    onTestFinished(reserveTop(56));
    // カードの高さは60px
    await showAt({ id: `e${DEEP}`, index: DEEP, top: -20 });
    expect(topOf(`項目${DEEP}`)).toBeCloseTo(56, 0);
  });

  it("奥から見せた画面でも、見ているカードの、上からの番号を覚える(上の列の裏に隠れたカードは数えない)", async () => {
    onTestFinished(reserveTop(56));
    await showAt({ id: `e${DEEP}`, index: DEEP, top: TOP });
    // 上の列の裏に、1枚すっかり隠れる所
    window.scrollBy(0, topOf(`項目${DEEP}`)! + 60 - 50);
    const next = { id: `e${DEEP + 1}`, index: DEEP + 1 };
    await expect.poll(() => history.state.place).toMatchObject(next);
  });

  it("並べ終える前に画面を移っても、失敗しない", async () => {
    onTestFinished(() => history.replaceState(null, ""));
    startScreen();
    history.replaceState({ place: { id: "e1", index: 1, top: TOP } }, "");
    const failed = vi.fn((e: PromiseRejectionEvent) => e.preventDefault());
    addEventListener("unhandledrejection", failed);
    onTestFinished(() => removeEventListener("unhandledrejection", failed));
    const list = mount(IncrementalList<Entry>, {
      target: document.body,
      props: { items: long, item },
    });
    flushSync();
    await unmount(list);
    await quietPeriod();
    expect(failed).not.toHaveBeenCalled();
  });

  it("並べるものが、出している範囲より前だけに減ったら、残りを出す(空に見えないように)", async () => {
    const { rerender } = await showAt({ id: `e${DEEP}`, index: DEEP, top: TOP });
    await rerender({ items: long.slice(0, 5) });
    expect(count()).toBe(5);
  });

  it("画面を出してから何かしていたら、戻さない(書き始めた欄から離れないように)", async () => {
    onTestFinished(() => history.replaceState(null, ""));
    startScreen();
    history.replaceState({ place: { id: `e${DEEP}`, index: DEEP, top: TOP } }, "");
    await userEvent.keyboard("a");
    await show(long);
    expect(firstRow()).toBe("項目0");
    expect(window.scrollY).toBe(0);
  });

  it("スクロールした所を覚え、作り直しても、同じカードを同じ高さに出す。頭に戻ったら、覚えない", async () => {
    onTestFinished(() => history.replaceState(null, ""));
    history.replaceState(null, "");
    const screen = await show(long);
    scrollPageTo(700);
    await expect.poll(() => history.state?.place).toBeDefined();
    const seen = [...document.querySelectorAll("li")].find(
      (row) => row.getBoundingClientRect().bottom > 0,
    )!;
    const [label, top] = [seen.textContent, seen.getBoundingClientRect().top];
    await screen.unmount();
    startScreen();
    // 離れている間に、もう通り過ぎた上のカードが1枚消えた
    await show(long.slice(1));
    expect(topOf(label)).toBeCloseTo(top, 0);
    scrollPageTo(0);
    await expect.poll(() => history.state.place).toBeUndefined();
  });
});

describe("ほかの端末・タブの変更が出たとき(arrivals が増えたとき)", () => {
  const list: Entry[] = Array.from({ length: STEP * 2 }, (_, i) => ({
    id: `e${i}`,
    label: `項目${i}`,
  }));
  const arrived = (n: number): Entry[] =>
    Array.from({ length: n }, (_, i) => ({ id: `new${i}`, label: `届いた${i}` }));

  // 行の中を選ぶ(行そのものは、アプリが選ぶことがあるだけのため)
  function focusInside(row: Element) {
    const inside = row.firstElementChild as HTMLElement;
    inside.tabIndex = -1;
    inside.focus({ preventScroll: true });
    return inside;
  }

  // 一覧の上に場所(アプリでは書く欄)を空けて並べ、scrollY だけスクロールする
  async function showScrolled(scrollY: number) {
    spaceAbove(0.25);
    onTestFinished(() => history.replaceState(null, ""));
    const { rerender } = await render(IncrementalList<Entry>, { items: list, item, arrivals: 0 });
    scrollPageTo(scrollY);
    return (items: Entry[], arrivals = 1) => rerender({ items, arrivals });
  }

  for (const anchoring of [true, false]) {
    describe(`ブラウザが位置を${anchoring ? "合わせる" : "合わせない"}とき`, () => {
      beforeEach(() => {
        if (!anchoring) withoutScrollAnchoring();
      });

      it("見ている一番上の行は、上に届いても動かない", async () => {
        const change = await showScrolled(1000);
        const row = rowInUse(document.querySelector("ul")!)!.textContent;
        const top = topOf(row);
        await change([...arrived(3), ...list]);
        expect(firstRow()).toBe("届いた0");
        expect(topOf(row)).toBeCloseTo(top, 0);
      });

      it("ページの頭にいても、選んでいる行は動かない", async () => {
        const change = await showScrolled(0);
        focusInside(rowOf("項目1")!);
        const top = topOf("項目1");
        await change([...arrived(1), ...list]);
        expect(topOf("項目1")).toBeCloseTo(top, 0);
      });

      it("使っている行が消えても、その下の行は動かない", async () => {
        const change = await showScrolled(1000);
        const i = list.findIndex(
          ({ label }) => label === rowInUse(document.querySelector("ul")!)!.textContent,
        );
        const next = list[i + 1].label;
        const top = topOf(next);
        await change(list.toSpliced(i, 1));
        expect(topOf(next)).toBeCloseTo(top, 0);
      });

      it(`一度に ${STEP} 件より多く届いても、見ている行は動かず、間を全部は並べない`, async () => {
        const change = await showScrolled(1000);
        const row = rowInUse(document.querySelector("ul")!)!.textContent;
        const top = topOf(row);
        await change([...arrived(STEP * 4), ...list]);
        expect(topOf(row)).toBeCloseTo(top, 0);
        expect(count()).toBeLessThan(STEP * 2);
      });
    });
  }

  it("一覧の終わりの方を見ていても、届いた分で押し出されて消えない", async () => {
    const change = await showScrolled(0);
    const row = rowOf(`項目${STEP - 1}`)!;
    row.focus();
    await change([...arrived(1), ...list]);
    expect(row.isConnected).toBe(true);
  });

  it("ページの頭にいて、行を選んでいなければ、動かさずに、届いたものを一番上に見せる", async () => {
    const change = await showScrolled(0);
    await change([...arrived(1), ...list]);
    expect(window.scrollY).toBe(0);
    expect(firstRow()).toBe("届いた0");
  });

  it("一覧の上の端が見えていて、多く届いたら、間を飛ばさずに、届いたものを一番上に見せる", async () => {
    const change = await showScrolled(10);
    await change([...arrived(STEP * 4), ...list]);
    expect(firstRow()).toBe("届いた0");
    expect(window.scrollY).toBe(10);
  });

  // ほかの端末のオフラインの間のメモ等、前に書いたものは、出しているカードの間に入る
  for (const [name, n] of [
    ["多く", STEP - 10],
    [`${STEP} 件より多く`, STEP * 4],
  ] as const) {
    it(`選んでいる行の上の、出しているカードの間に${name}入っても、その行は動かず、選んだまま`, async () => {
      withoutScrollAnchoring();
      const [i, top] = [STEP * 4, 100];
      const { rerender } = await showAt({ id: `e${i}`, index: i, top });
      const row = rowOf(`項目${i}`)!;
      row.focus({ preventScroll: true });
      await rerender({ items: long.toSpliced(i - 10, 0, ...arrived(n)), arrivals: 1 });
      expect(document.activeElement).toBe(row);
      expect(row.getBoundingClientRect().top).toBeCloseTo(top, 0);
      expect([...row.parentElement!.children].indexOf(row)).toBeGreaterThanOrEqual(STEP / 2);
      expect(count()).toBeLessThanOrEqual(STEP * 2);
    });
  }

  it("見ている行の上の、出しているカードの間に多く入っても、その行は動かない(何も選んでいないとき)", async () => {
    withoutScrollAnchoring();
    const change = await showScrolled(1500);
    const row = rowInUse(document.querySelector("ul")!)!;
    const { top } = row.getBoundingClientRect();
    await change(list.toSpliced(5, 0, ...arrived(STEP * 4)));
    expect(row.getBoundingClientRect().top).toBeCloseTo(top, 0);
    expect(count()).toBeLessThanOrEqual(STEP * 2);
  });

  it("ページの頭で、アプリが選んだ行があっても(スマホで追加した後)、動かさずに、届いたものを一番上に見せる", async () => {
    const change = await showScrolled(0);
    rowOf("項目0")!.focus();
    await change([...arrived(1), ...list]);
    expect(window.scrollY).toBe(0);
  });

  it("続きを足した後に、見ている行の下がまとめて消えても、その行は動かない", async () => {
    withoutScrollAnchoring();
    spaceAbove(0.25);
    const { rerender } = await render(IncrementalList<Entry>, { items: long, item, arrivals: 0 });
    scrollToBottom();
    await expect.poll(count).toBe(STEP * 2);
    const label = `項目${STEP + 20}`;
    scrollPageTo(topOf(label) + window.scrollY - 5);
    const top = topOf(label);
    await rerender({ items: long.toSpliced(STEP + 22, STEP - 22), arrivals: 1 });
    expect(topOf(label)).toBeCloseTo(top, 0);
  });

  it("見ている行の下に多く入っても、間を全部は並べない", async () => {
    const change = await showScrolled(300);
    await change(list.toSpliced(20, 0, ...arrived(STEP * 6)));
    expect(count()).toBeLessThanOrEqual(STEP * 2);
  });

  it("ページの頭にいて、間に多く入ったら、一番上から並べ、間を全部は並べない", async () => {
    const change = await showScrolled(0);
    await change(list.toSpliced(5, 0, ...arrived(STEP * 6)));
    expect(firstRow()).toBe("項目0");
    expect(count()).toBeLessThanOrEqual(STEP * 2);
  });

  it("出しているものが全て入れ替わったら、一番上から並べる", async () => {
    const change = await showScrolled(1000);
    await change(arrived(STEP * 2));
    expect(firstRow()).toBe("届いた0");
  });

  it("画面の外で画像を縮めている途中のカードは、間に多く入っても消えない(消すと、画像が付かないため)", async () => {
    const change = await showScrolled(1500);
    const row = rowOf("項目2")!;
    row.firstElementChild!.setAttribute("data-resizing", "true");
    await change(list.toSpliced(5, 0, ...arrived(STEP * 2)));
    expect(row.isConnected).toBe(true);
  });

  it("ページの頭にいて届いても、最後の方で画像を縮めている途中のカードは消えない", async () => {
    const change = await showScrolled(0);
    const row = rowOf(`項目${STEP - 1}`)!;
    row.firstElementChild!.setAttribute("data-resizing", "true");
    await change([...arrived(1), ...list]);
    expect(row.isConnected).toBe(true);
    await change([...arrived(STEP * 2), ...list], 2);
    expect(row.isConnected).toBe(true);
  });

  it("一覧の上の端が見えていて、多く届いても、選んでいる行は動かず、選んだまま", async () => {
    const change = await showScrolled(0);
    const row = rowOf("項目1")!;
    const inside = focusInside(row);
    const { top } = row.getBoundingClientRect();
    await change([...arrived(STEP * 4), ...list]);
    // 上の印が近ければ、足し始める間を置く
    await quietPeriod();
    expect(document.activeElement).toBe(inside);
    expect(row.getBoundingClientRect().top).toBeCloseTo(top, 0);
  });

  for (const [name, n] of [
    ["少し", 1],
    ["多く", STEP * 4],
  ] as const) {
    it(`ページの頭にいて、画面の外の行の中を選んでいるとき、${name}届いても、見ている行は動かず、選んだまま(続けて打ったキーが失われないように)`, async () => {
      const change = await showScrolled(0);
      const inside = focusInside(rowOf(`項目${STEP - 1}`)!);
      const top = topOf("項目0");
      await change([...arrived(n), ...list]);
      // 上の印が近ければ、一番上のものに替える間を置く
      await quietPeriod();
      expect(document.activeElement).toBe(inside);
      expect(topOf("項目0")).toBeCloseTo(top, 0);
      expect(count()).toBeLessThanOrEqual(STEP * 2);
    });
  }

  it("奥の行の中を選んでいるとき、出している上のものが全て消えても、その行は動かず、選んだまま", async () => {
    spaceAbove(0.25);
    const [i, top] = [STEP * 4, 100];
    const { rerender } = await showAt({ id: `e${i}`, index: i, top });
    const inside = focusInside(rowOf(`項目${i}`)!);
    await rerender({ items: long.toSpliced(i - STEP, STEP), arrivals: 1 });
    // 上の印が近ければ、一番上のものに替える間を置く
    await quietPeriod();
    expect(document.activeElement).toBe(inside);
    expect(topOf(`項目${i}`)).toBeCloseTo(top, 0);
  });

  it("奥を見ていて、見えている行が上のものと一緒に全て消えたら、残る次の行をその所に出し、画面の外で選んでいる行は選んだまま", async () => {
    spaceAbove(0.25);
    const [i, top] = [STEP * 4, 100];
    const { rerender } = await showAt({ id: `e${i}`, index: i, top });
    const seen = topOf(rowInUse(document.querySelector("ul")!)!.textContent);
    // 出しているのは、見ている行の後に STEP / 2 件
    const inside = focusInside(rowOf(`項目${i + STEP / 2 - 1}`)!);
    const next = i + STEP / 2 - 4;
    await rerender({ items: long.toSpliced(i - STEP, next - i + STEP), arrivals: 1 });
    // 上の印が近ければ、一番上のものに替える間を置く
    await quietPeriod();
    expect(document.activeElement).toBe(inside);
    expect(topOf(`項目${next}`)).toBeCloseTo(Math.max(0, seen), 0);
  });

  it("縦に長い画面の下の方の行の中を選んでいるとき、出している上のものが全て消えても、その行は動かず、選んだまま", async () => {
    await setViewport({ ...DEFAULT_SIZE, height: 1300 });
    spaceAbove(0.1);
    const [i, top] = [STEP * 4, 1100];
    const { rerender } = await showAt({ id: `e${i}`, index: i, top });
    const inside = focusInside(rowOf(`項目${i}`)!);
    await rerender({ items: long.toSpliced(i - STEP, STEP), arrivals: 1 });
    // 上の印が近ければ、一番上のものに替える間を置く
    await quietPeriod();
    expect(document.activeElement).toBe(inside);
    expect(topOf(`項目${i}`)).toBeCloseTo(top, 0);
  });

  it("画面の途中の行の中を選んでいて、見えているその下の行と一緒に消えたら、残る次の行を、選んでいた行の所に出す", async () => {
    const [i, top] = [STEP * 4, 400];
    const { rerender } = await showAt({ id: `e${i}`, index: i, top });
    focusInside(rowOf(`項目${i}`)!);
    // 選んでいた行ごと消える
    allowFocusLoss();
    await rerender({ items: long.toSpliced(i, STEP / 2 - 2), arrivals: 1 });
    expect(topOf(`項目${i + STEP / 2 - 2}`)).toBeCloseTo(top, 0);
  });

  it("画面いっぱいの長い行を途中まで読んでいて、その行が消えたら、次の行を、上の列の下に頭から見せる", async () => {
    onTestFinished(reserveTop(56));
    const i = STEP * 4;
    const { rerender } = await showAt({ id: `e${i}`, index: i, top: 100 });
    (rowOf(`項目${i}`)!.firstElementChild as HTMLElement).style.height = "3000px";
    window.scrollBy(0, topOf(`項目${i}`) + 1500);
    await rerender({ items: long.toSpliced(i, 1), arrivals: 1 });
    expect(topOf(`項目${i + 1}`)).toBeCloseTo(56, 0);
  });

  // 少しずつ何度も届く(API でまとめて足している間等)。どれも、一番上に入る
  async function arriveBitByBit(change: Awaited<ReturnType<typeof showScrolled>>) {
    const received = arrived(STEP * 4);
    const bit = STEP / 2;
    for (let left = received.length - bit; left >= 0; left -= bit)
      await change([...received.slice(left), ...list], received.length - left);
  }

  it("ページの頭にいて、少しずつ何度も届いても、並べる数が増え続けない", async () => {
    const change = await showScrolled(0);
    await arriveBitByBit(change);
    expect(firstRow()).toBe("届いた0");
    expect(count()).toBeLessThanOrEqual(STEP * 2);
  });

  it("続きを足した後の終わりの方を見ていて、少しずつ何度も届いても、見ている行は動かず、並べる数が増え続けない", async () => {
    withoutScrollAnchoring();
    const change = await showScrolled(0);
    scrollToBottom();
    await expect.poll(count).toBe(STEP * 2);
    const label = `項目${STEP * 2 - 20}`;
    scrollPageTo(topOf(label) + window.scrollY - 5);
    const top = topOf(label);
    await arriveBitByBit(change);
    expect(topOf(label)).toBeCloseTo(top, 0);
    expect(count()).toBeLessThanOrEqual(STEP * 2);
  });

  it("選んでいる行が消えて、同時に届いても、代わりに選ぶ隣の行は消えない(card-list-focus.ts の followCards が、消えた後に選ぶ)", async () => {
    const change = await showScrolled(0);
    scrollToBottom();
    await expect.poll(count).toBe(STEP * 2);
    scrollPageTo(1500);
    const i = STEP * 2 - 5;
    focusInside(rowOf(`項目${i}`)!);
    const next = rowOf(`項目${i + 1}`)!;
    // 選んでいた行ごと消える
    allowFocusLoss();
    await change([...arrived(8), ...list.toSpliced(i, 1)]);
    expect(next.isConnected).toBe(true);
  });

  it("届くのと同時に、見えている一番上の行が消えても、並べる数が増えない", async () => {
    const change = await showScrolled(0);
    scrollToBottom();
    await expect.poll(count).toBe(STEP * 2);
    scrollPageTo(topOf(`項目${STEP + 20}`) + window.scrollY - 5);
    const seen = rowInUse(document.querySelector("ul")!)!.textContent;
    await change([...arrived(STEP / 2), ...list.filter(({ label }) => label !== seen)]);
    expect(count()).toBe(STEP * 2);
  });

  it("縦に長い画面で、途中を見ていて、少しずつ何度も届いても、並べる数が増え続けない", async () => {
    await setViewport({ ...DEFAULT_SIZE, height: 1300 });
    const { rerender } = await render(IncrementalList<Entry>, { items: long, item, arrivals: 0 });
    scrollToBottom();
    await expect.poll(count).toBe(STEP * 2);
    scrollPageTo(topOf(`項目${STEP + 10}`) + window.scrollY - 5);
    const received = arrived(STEP * 4);
    for (let n = 10; n <= received.length; n += 10) {
      await rerender({ items: [...received.slice(-n), ...long], arrivals: n });
      // 下の印が近ければ、足す間を置く
      await nextFrame();
      await nextFrame();
    }
    expect(count()).toBeLessThanOrEqual(STEP * 3);
  });

  it("縦に長い画面の下の方の行の中を選んでいて、少しずつ何度も届いても、その行は動かず、選んだままで、並べる数が増え続けない", async () => {
    await setViewport({ ...DEFAULT_SIZE, height: 2400 });
    spaceAbove(0.1);
    const { rerender } = await render(IncrementalList<Entry>, { items: long, item, arrivals: 0 });
    scrollToBottom();
    await expect.poll(count).toBe(STEP * 2);
    scrollPageTo(0);
    const inside = focusInside(rowOf("項目30")!);
    const top = topOf("項目30");
    const received = arrived(STEP * 4);
    for (let n = 5; n <= received.length; n += 5) {
      await rerender({ items: [...received.slice(-n), ...long], arrivals: n });
      // 上の印が近ければ、一番上のものに替える間を置く
      await nextFrame();
      await nextFrame();
    }
    expect(document.activeElement).toBe(inside);
    expect(topOf("項目30")).toBeCloseTo(top, 0);
    expect(count()).toBeLessThanOrEqual(STEP * 3);
  });

  it("ページの頭にいて、画面の外の行そのものを選んでいるとき、届いたものを一番上に見せ、行は選んだまま", async () => {
    const change = await showScrolled(0);
    scrollToBottom();
    await expect.poll(count).toBe(STEP * 2);
    scrollPageTo(0);
    const row = rowOf(`項目${STEP * 2 - 20}`)!;
    row.focus({ preventScroll: true });
    await change([...arrived(STEP - 10), ...list]);
    // 上の印が近ければ、一番上のものに替える間を置く
    await quietPeriod();
    expect(firstRow()).toBe("届いた0");
    expect(document.activeElement).toBe(row);
  });

  it("続きを何度も足した後の奥を見ていて届いても、上に出している行は、ほとんど外さない", async () => {
    onTestFinished(() => history.replaceState(null, ""));
    const { rerender } = await render(IncrementalList<Entry>, { items: long, item, arrivals: 0 });
    for (const expected of [STEP * 2, STEP * 3]) {
      scrollToBottom();
      await expect.poll(count).toBe(expected);
    }
    scrollPageTo(topOf(`項目${STEP * 2 + 10}`) + window.scrollY - 5);
    await rerender({ items: [...arrived(1), ...long], arrivals: 1 });
    expect(rowOf("項目0")).toBeDefined();
    expect(count()).toBe(STEP * 3);
  });

  it(`出しているのが ${STEP} 件だけなら、届いた分だけ増え、最後の行も残る`, async () => {
    const change = await showScrolled(0);
    const last = rowOf(`項目${STEP - 1}`)!;
    await change([...arrived(1), ...list]);
    expect(last.isConnected).toBe(true);
  });

  it("続きを足した後、ページの頭にいて、少しずつ何度も届いても、画面の外で選んでいる行は消えない", async () => {
    const change = await showScrolled(0);
    scrollToBottom();
    await expect.poll(count).toBe(STEP * 2);
    const inside = focusInside(rowOf(`項目${STEP * 2 - 1}`)!);
    scrollPageTo(0);
    await arriveBitByBit(change);
    expect(document.activeElement).toBe(inside);
    // 見ている所から、選んでいる行までと、その前後
    expect(count()).toBeLessThanOrEqual(STEP * 3);
  });

  it("少ないとき、届いた後にここで足しても、最後のものが押し出されて消えない", async () => {
    const few = long.slice(0, 3);
    const { rerender } = await render(IncrementalList<Entry>, { items: few, item, arrivals: 0 });
    const received = [...arrived(1), ...few];
    await rerender({ items: received, arrivals: 1 });
    const last = rowOf("項目2")!;
    await rerender({ items: [{ id: "mine", label: "書いた" }, ...received], arrivals: 1 });
    expect(last.isConnected).toBe(true);
    expect(count()).toBe(5);
  });

  it("動かさなくてよい変更では、進んでいる途中のスクロールを止めない", async () => {
    const change = await showScrolled(100);
    window.scrollTo({ top: 1500, behavior: "smooth" });
    await nextFrame();
    await change([...list]);
    await expect.poll(() => window.scrollY).toBe(1500);
  });

  it("ここでの変更(arrivals が増えていない)では、合わせない(足したカードが見えるように)", async () => {
    withoutScrollAnchoring();
    const change = await showScrolled(30);
    await change([...arrived(1), ...list], 0);
    expect(window.scrollY).toBe(30);
  });

  it("ほかからの変更の後の、ここでの変更でも、合わせない", async () => {
    withoutScrollAnchoring();
    const change = await showScrolled(30);
    await change([...arrived(1), ...list]);
    const { scrollY } = window;
    await change(list);
    expect(window.scrollY).toBe(scrollY);
  });

  it("上のものがまとめて消えても、見ている行は動かず、その下に並ぶものも減らない", async () => {
    const change = await showScrolled(0);
    const label = `項目${STEP - 5}`;
    scrollPageTo(topOf(label) + window.scrollY - 5);
    const gone = STEP - 25;
    await change(list.slice(gone));
    expect(rowOf(label)).toBeDefined();
    expect(count()).toBe(STEP);
  });

  for (const [what, change] of [
    ["まとめて消えて", (long: Entry[]) => long.slice(STEP)],
    ["まとめて届いて", (long: Entry[]) => [...arrived(STEP + 1), ...long]],
  ] as const) {
    it(`奥のカードから見せているときに、上のものが${what}も、見ている行は動かず、出している件数も変わらない`, async () => {
      const [i, top] = [STEP * 4, 100];
      const { rerender } = await showAt({ id: `e${i}`, index: i, top });
      await rerender({ items: change(long), arrivals: 1 });
      expect(topOf(`項目${i}`)).toBeCloseTo(top, 0);
      expect(count()).toBe(STEP);
    });
  }

  it("続きを足した後に届いても、見ている行は動かない", async () => {
    withoutScrollAnchoring();
    const change = await showScrolled(0);
    scrollToBottom();
    await expect.poll(count).toBe(STEP * 2);
    const label = `項目${STEP + 10}`;
    scrollPageTo(topOf(label) + window.scrollY - 5);
    const top = topOf(label);
    await change([...arrived(1), ...list]);
    expect(topOf(label)).toBeCloseTo(top, 0);
  });
});
