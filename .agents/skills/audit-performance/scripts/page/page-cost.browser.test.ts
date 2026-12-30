import { afterEach, beforeEach, expect, it } from "vitest";
import { newDevice } from "../../../audit/scripts/app/app.ts";
import { openSmallPage } from "../../../audit/scripts/test/small-page.ts";
import { costOf, memoryOf, observe, startOf } from "./page-cost.ts";

let page: Awaited<ReturnType<typeof openSmallPage>>;
beforeEach(async () => {
  page = await openSmallPage(async (browser) => {
    const device = await newDevice(browser);
    await observe(device);
    return device;
  });
});
afterEach(() => page.close());

// 押すと、busy ミリ秒の間、画面を止めてから、要素を added 個足すボタン
async function showButton(busy: number, added: number) {
  await page.show("<button>押す</button>");
  await page.tab.evaluate(
    ([busy, added]) => {
      document.querySelector("button")!.addEventListener("click", () => {
        const end = performance.now() + busy!;
        while (performance.now() < end);
        for (let i = 0; i < added!; i++)
          document.querySelector("main")!.append(document.createElement("p"));
      });
    },
    [busy, added],
  );
}
const press = () => page.tab.getByRole("button").click();

it("操作で画面が止まった長さと、描かれるまでの待ち、増えた要素の数を返す", async () => {
  await showButton(150, 3);
  const cost = await costOf(page.tab, press);
  expect(cost.longest).toBeGreaterThanOrEqual(150);
  expect(cost.wait).toBeGreaterThanOrEqual(150);
  expect(cost.busy).toBeGreaterThanOrEqual(150);
  expect(cost.elements).toBe(3);
  expect(cost.layouts).toBeGreaterThan(0);
});

it("前の操作の分は、次の操作に入れない", async () => {
  await showButton(150, 3);
  await costOf(page.tab, press);
  const cost = await costOf(page.tab, async () => {});
  expect(cost).toMatchObject({ wait: 0, elements: 0 });
  expect(cost.longest).toBeLessThan(150);
});

it("操作の後に始まる処理も、一段落するまで数える", async () => {
  await page.show("");
  const cost = await costOf(page.tab, () =>
    page.tab.evaluate(() => {
      setTimeout(() => {
        const end = performance.now() + 120;
        while (performance.now() < end);
      }, 100);
    }),
  );
  expect(cost.longest).toBeGreaterThanOrEqual(120);
});

it("開いてから、探すものが出て、画面が止まらなくなるまでを返す", async () => {
  await page.device.addInitScript(() => {
    addEventListener("DOMContentLoaded", () =>
      setTimeout(() => {
        document.querySelector("main")!.innerHTML = "<h1>出た</h1>";
        setTimeout(() => {
          const end = performance.now() + 100;
          while (performance.now() < end);
        }, 50);
      }, 200),
    );
  });
  const start = await startOf(page.tab, () => page.tab.reload(), "h1");
  expect(start.shown).toBeGreaterThanOrEqual(200);
  expect(start.paint).toBeGreaterThanOrEqual(200);
  // 出たと気付くのが遅れても変わらないように、開き始めから数える
  expect(start.free).toBeGreaterThanOrEqual(350);
  expect(start.longest).toBeGreaterThanOrEqual(100);
});

it("ひとりでに下がった分を、ずれとして数える", async () => {
  await page.device.addInitScript(() => {
    addEventListener("DOMContentLoaded", () => {
      const main = document.querySelector("main")!;
      main.innerHTML = '<div id="late"></div><p style="height: 300px">本文</p>';
      // 一度描いてから、すぐに下げる(遅らせると、一段落したと見なされた後になることがある)
      const lower = () => (document.getElementById("late")!.style.height = "200px");
      requestAnimationFrame(() => requestAnimationFrame(lower));
    });
  });
  const { shift } = await startOf(page.tab, () => page.tab.reload(), "p");
  expect(shift).toBeGreaterThan(0.01);
});

it("押したすぐ後に動いた分は、ずれに数えない", async () => {
  await page.device.addInitScript(() => {
    addEventListener("DOMContentLoaded", () => {
      const main = document.querySelector("main")!;
      main.innerHTML =
        '<button>開く</button><div id="late"></div><p style="height: 300px">本文</p>';
      main.querySelector("button")!.addEventListener("click", () => {
        document.getElementById("late")!.style.height = "200px";
      });
    });
  });
  const open = async () => {
    await page.tab.reload();
    await page.tab.getByRole("button").click();
  };
  expect((await startOf(page.tab, open, "p")).shift).toBe(0);
});

it("使い終えたものを除いた、残っているものの数を返す", async () => {
  const before = await memoryOf(page.tab);
  await page.show("<p></p>".repeat(1000));
  const held = await memoryOf(page.tab);
  await page.show("");
  const after = await memoryOf(page.tab);
  expect(held.nodes - before.nodes).toBeGreaterThanOrEqual(1000);
  expect(after.nodes - before.nodes).toBeLessThan(100);
});
