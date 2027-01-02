import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newDevice, PHONE } from "./app.ts";
import { commit, compose, holdKey, imeKey, pressSlowly, pressTwice, typeAtEnd } from "./input.ts";
import { openSmallPage } from "../test/small-page.ts";

type SmallPage = Awaited<ReturnType<typeof openSmallPage>>;

describe.each([
  ["マウス", (browser: SmallPage["browser"]) => newDevice(browser)],
  ["指", (browser: SmallPage["browser"]) => newDevice(browser, PHONE)],
])("%sで2度押す", (_, prepare) => {
  let page: SmallPage;
  beforeAll(async () => {
    page = await openSmallPage(prepare);
  });
  afterAll(() => page?.close());

  const pressed = () => page.tab.evaluate(() => document.title);
  // 押したボタンの名前を、順に title に貯める
  const show = (html: string) =>
    page.show(`<div onclick="document.title += event.target.closest('button')?.ariaLabel ?? '-'">
      ${html}</div>`);

  it("ボタンが動かなければ、同じものを2度押す", async () => {
    await page.tab.evaluate(() => (document.title = ""));
    await show(`<button aria-label="残る"><i>中の印</i></button>`);
    const { found } = await pressTwice(page.tab.getByRole("button", { name: "残る" }));
    expect(found).toBe("the same");
    expect(await pressed()).toBe("残る残る");
  });

  it("1度目でボタンが動けば、追いかけずに同じ所を押し、2度目が届いたものを返す", async () => {
    await page.tab.evaluate(() => (document.title = ""));
    await show(
      `<button aria-label="消える" onclick="setTimeout(() => this.remove())">×</button>
      <button aria-label="次"><i>×</i></button>`.replaceAll(
        "<button",
        `<button style="display: block; width: 90px; height: 90px"`,
      ),
    );
    const { found } = await pressTwice(page.tab.getByRole("button", { name: "消える" }));
    expect(found).toBe("<button> 次");
    expect(await pressed()).toBe("消える次");
  });

  it("画面に届いた2度の間を返し、それは渡した長さより短くない", async () => {
    await show(`<button aria-label="残る"></button>`);
    const button = page.tab.getByRole("button", { name: "残る" });
    const times = await page.tab.evaluateHandle(() => {
      const times: number[] = [];
      addEventListener("pointerdown", (e) => times.push(e.timeStamp));
      return times;
    });
    const { gap } = await pressTwice(button, 200);
    const [first, second] = await times.jsonValue();
    expect(gap).toBe(Math.round(second! - first!));
    // タイマーは、数ミリ秒早く鳴ることがある
    expect(gap).toBeGreaterThan(195);
  });

  it("1度目で画面が渡した長さより長く固まれば、もう待たずに押し、実際に空いた間を返す", async () => {
    await show(`<button aria-label="固まる" onclick="
      const until = performance.now() + 300; while (performance.now() < until);"></button>`);
    // 固まっていた間を差し引かずに待つと、600ms 近くになる
    const { gap } = await pressTwice(page.tab.getByRole("button", { name: "固まる" }), 290);
    expect(gap).toBeGreaterThanOrEqual(300);
    expect(gap).toBeLessThan(500);
  });
});

describe("指で2度押す", () => {
  let page: SmallPage;
  beforeAll(async () => {
    page = await openSmallPage((browser) => newDevice(browser, PHONE));
  });
  afterAll(() => page?.close());

  it("点の下ではなく少し横のボタンに届けば、そのボタンを、押して変わる前の名前で返す", async () => {
    const at = (left: number) =>
      `position: absolute; left: ${left}px; top: 100px; width: 40px; height: 40px`;
    // 1度目で消えるボタンの真ん中は、左から120px。次のボタンは、その6px右から始まる
    await page.show(`<button style="${at(126)}" aria-label="次" onpointerdown="this.ariaLabel = '押した後'"
        onclick="document.title = '次に届いた'"></button>
      <button style="${at(100)}" onclick="setTimeout(() => this.remove())">消える</button>`);
    const { found } = await pressTwice(page.tab.getByText("消える"));
    expect(found).toBe("<button> 次");
    expect(await page.tab.title()).toBe("次に届いた");
  });
});

describe("1度押す・変換する", () => {
  let page: SmallPage;
  beforeAll(async () => {
    page = await openSmallPage();
  });
  afterAll(() => page?.close());

  it("ゆっくり押すと、押している間に動いたボタンは、押したことにならない", async () => {
    // すぐに離せば、動く前に押し終わる長さ
    await page.show(`<button onpointerdown="setTimeout(() => (this.style.marginTop = '300px'), 75)"
      onclick="document.title = '押せた'">動く</button>`);
    await pressSlowly(page.tab.getByRole("button"));
    expect(await page.tab.title()).not.toBe("押せた");
  });

  it("キーを押し続けると、1度押した後に、繰り返しが選んだ数だけ届き、最後に離す", async () => {
    await page.show("<input>");
    await page.tab.evaluate(() => {
      const input = document.querySelector("input")!;
      const log: string[] = [];
      Object.assign(window, { log });
      input.addEventListener("keydown", (e) => log.push(e.repeat ? "繰り返し" : "押す"));
      input.addEventListener("keyup", () => log.push("離す"));
      input.focus();
    });
    await holdKey(page.tab, "a", 2);
    expect(await page.tab.evaluate(() => (window as unknown as { log: string[] }).log)).toEqual([
      "押す",
      "繰り返し",
      "繰り返し",
      "離す",
    ]);
    expect(await page.tab.locator("input").inputValue()).toBe("aaa");
  });

  it("欄の終わりに、1文字ずつ、間をあけてキーで打ち、欄から離れない", async () => {
    await page.show("<textarea>牛乳</textarea>");
    await page.tab.evaluate(() => {
      const field = document.querySelector("textarea")!;
      const times: number[] = [];
      Object.assign(window, { times });
      field.addEventListener("keydown", () => times.push(performance.now()));
    });
    const field = page.tab.locator("textarea");
    await typeAtEnd(field, " ab", 200);
    expect(await field.inputValue()).toBe("牛乳 ab");
    const times = await page.tab.evaluate(() => (window as unknown as { times: number[] }).times);
    expect(times).toHaveLength(3);
    // タイマーは、数ミリ秒早く鳴ることがある
    expect(times[2]! - times[0]!).toBeGreaterThan(380);
    expect(await page.tab.evaluate(() => document.activeElement?.localName)).toBe("textarea");
  });

  it("変換中の文字・確定・IME のキーを、本物の変換と同じ知らせで送る", async () => {
    await page.show("<input>");
    await page.tab.evaluate(() => {
      const input = document.querySelector("input")!;
      const log: string[] = [];
      Object.assign(window, { log });
      input.addEventListener("keydown", (e) => log.push(`${e.key} ${e.keyCode} ${e.isComposing}`));
      input.addEventListener("compositionend", () => log.push(`end ${input.value}`));
      input.focus();
    });
    await compose(page.tab, "にほん");
    await imeKey(page.tab, "Enter");
    await commit(page.tab, "日本");
    await imeKey(page.tab, "Enter");
    expect(await page.tab.evaluate(() => (window as unknown as { log: string[] }).log)).toEqual([
      "Enter 229 true",
      "end 日本",
      "Enter 229 false",
    ]);
  });
});
