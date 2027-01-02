import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { countLeftovers, countStarted, watchStarted } from "./inspect.ts";

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(() => browser?.close());

it("残っているものだけを数え、捨てたものは数えない", async () => {
  const tab = await browser.newPage();
  await tab.setContent("<main></main>");
  const before = await countLeftovers(tab);
  await tab.evaluate(() => {
    const add = () => {
      const button = document.createElement("button");
      button.addEventListener("click", () => {});
      return button;
    };
    for (let i = 0; i < 10; i++) add();
    document.querySelector("main")!.append(add(), add());
  });
  const { listeners, nodes } = await countLeftovers(tab);
  expect([listeners - before.listeners, nodes - before.nodes]).toEqual([2, 2]);
});

describe("始めたまま終えていないもの", () => {
  async function openWatched() {
    const device = await browser.newContext();
    await watchStarted(device);
    const tab = await device.newPage();
    await tab.goto("about:blank");
    return tab;
  }

  it("object URL は、消すまで数える", async () => {
    const tab = await openWatched();
    await tab.evaluate(() => {
      const [first] = [1, 2].map(() => URL.createObjectURL(new Blob(["a"])));
      URL.revokeObjectURL(first!);
    });
    expect(await countStarted(tab)).toEqual({ urls: 1, observed: 0, timers: {} });
  });

  it("タイマーは、動き終えるか、止めるまで、待ち時間ごとに数える", async () => {
    const tab = await openWatched();
    await tab.evaluate(async () => {
      setTimeout(() => {}, 1_000_000);
      setInterval(() => {}, 2_000_000);
      clearTimeout(setTimeout(() => {}, 1_000_000));
      clearInterval(setInterval(() => {}, 1_000_000));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(await countStarted(tab)).toEqual({
      urls: 0,
      observed: 0,
      timers: { 1_000_000: 1, 2_000_000: 1 },
    });
  });

  it("見張る要素は、外すか、見張りをやめるまで数える", async () => {
    const tab = await openWatched();
    await tab.evaluate(() => {
      const [a, b, c] = ["a", "b", "c"].map((id) => {
        const element = document.createElement("p");
        element.id = id;
        document.body.append(element);
        return element;
      });
      const kept = new ResizeObserver(() => {});
      kept.observe(a!);
      kept.observe(a!);
      kept.observe(b!);
      kept.unobserve(b!);
      const ended = new IntersectionObserver(() => {});
      ended.observe(a!);
      ended.observe(c!);
      ended.disconnect();
      // 見張るもの自体が片付くと、やめなくても数えなくなるため、持ち続ける
      Object.assign(window, { ended });
      new MutationObserver(() => {}).observe(c!, { childList: true });
    });
    expect(await countStarted(tab)).toEqual({ urls: 0, observed: 2, timers: {} });
  });

  it("捨てた要素は、見張りをやめていなくても数えない", async () => {
    const tab = await openWatched();
    await tab.evaluate(() => {
      new MutationObserver(() => {}).observe(document.createElement("p"), { childList: true });
    });
    expect((await countStarted(tab)).observed).toBe(0);
  });

  it("覚えている間も、終えたものは本当に終わる", async () => {
    const tab = await openWatched();
    const seen = await tab.evaluate(async () => {
      const seen: string[] = [];
      clearTimeout(setTimeout(() => seen.push("timer"), 0));
      const url = URL.createObjectURL(new Blob(["a"]));
      URL.revokeObjectURL(url);
      await fetch(url).then(
        () => seen.push("url"),
        () => {},
      );
      const [left, ended] = ["left", "ended"].map((name) => {
        const element = document.body.appendChild(document.createElement("p"));
        const observer = new ResizeObserver(() => seen.push(name));
        observer.observe(element);
        return { element, observer };
      });
      left!.observer.unobserve(left!.element);
      ended!.observer.disconnect();
      // 見張りの知らせは、次の次の描画までには届く
      for (let i = 0; i < 3; i++) await new Promise((next) => requestAnimationFrame(next));
      return seen;
    });
    expect(seen).toEqual([]);
  });

  it("開く前に覚えさせていなければ、数えずに止まる", async () => {
    const tab = await browser.newPage();
    await expect(countStarted(tab)).rejects.toThrow("call watchStarted");
  });
});
