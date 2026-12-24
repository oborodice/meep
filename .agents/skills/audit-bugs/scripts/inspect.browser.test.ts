import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { openSmallPage } from "../../audit/scripts/test/small-page.ts";
import { countLeftovers, readApi } from "./inspect.ts";

let page: Awaited<ReturnType<typeof openSmallPage>>;
beforeAll(async () => {
  page = await openSmallPage();
});
afterAll(() => page?.close());
beforeEach(() => void (page.server.received.length = 0));

it("外部用の API を、合言葉を付けて読む", async () => {
  Object.assign(page.server.answer, { status: 200, body: '{"memos":[]}' });
  expect(await readApi(page.tab, "memos?category=c1")).toEqual({ memos: [] });
  const [{ url, headers }] = page.server.received;
  expect([url, headers.authorization]).toEqual(["/api/v1/memos?category=c1", "Bearer local"]);
});

it("API が断ったら、理由と一緒に投げる", async () => {
  Object.assign(page.server.answer, { status: 401, body: "Unauthorized" });
  await expect(readApi(page.tab)).rejects.toThrow("401 Unauthorized");
});

it("残っているものだけを数え、捨てたものは数えない", async () => {
  await page.show("");
  const before = await countLeftovers(page.tab);
  await page.tab.evaluate(() => {
    const add = () => {
      const button = document.createElement("button");
      button.addEventListener("click", () => {});
      return button;
    };
    for (let i = 0; i < 10; i++) add();
    document.querySelector("main")!.append(add(), add());
  });
  const { listeners, nodes } = await countLeftovers(page.tab);
  expect([listeners - before.listeners, nodes - before.nodes]).toEqual([2, 2]);
});
