import { expect, it, vi } from "vitest";
import { dataOf } from "../large-data.ts";
import { initOf, measuredRequests, putImages, type Sent } from "./requests.ts";

const requests = measuredRequests(500, "local");

it("同じリクエストを続けて送るとき、書き込みは毎回違う相手・印にする(送り直しとして読み飛ばされないように)", () => {
  // サインインは、送るたびに新しい端末になるため、同じでよい
  const writes = requests.filter(
    ({ name, request }) => name !== "sign in" && request(0).method !== undefined,
  );
  expect(writes.length).toBeGreaterThan(5);
  for (const { name, request } of writes) {
    const [first, second] = [request(0), request(1)];
    expect([first.path, first.body], name).not.toEqual([second.path, second.body]);
  }
});

it("変えるメモは、違う種類の書き込みの間で重ならない", () => {
  const paths = requests
    .filter(({ request }) => request(0).path.includes("/memos/"))
    .flatMap(({ request }) =>
      Array.from({ length: 6 }, (_, n) => request(n).path.split("/").at(-1)),
    );
  expect(new Set(paths).size).toBe(paths.length);
});

it("読むだけのものを、書くものより先に送る(一番新しい番号が変わる前に)", () => {
  const methods = requests.map(({ request }) => request(0).method);
  const firstWrite = methods.findIndex((method) => method !== undefined);
  const pulls = requests.map(({ request }) => request(0).path.includes("/changes?"));
  expect(pulls).toContain(true);
  expect(pulls.lastIndexOf(true)).toBeLessThan(firstWrite);
});

it("守りを通るためのヘッダに、中身の形式を足す。中身がなければ足さない", () => {
  const guard = { cookie: "a" };
  const sent = { path: "/", method: "PUT", type: "image/webp", body: "x" };
  expect(initOf(sent, guard).headers).toEqual({ cookie: "a", "content-type": "image/webp" });
  expect(initOf({ path: "/" }, guard).headers).toEqual(guard);
});

it("メモの画像を、大きい画像とサムネイルの両方とも、1つずつ置く", async () => {
  const { memos } = dataOf(1000, 0);
  const paths: string[] = [];
  await putImages(memos, async ({ path }: Sent) => {
    paths.push(path);
    return new Response(null, { status: 204 });
  });
  // 5件に1件の画像が、今ある1000件と、ゴミ箱の50件に付く
  expect(paths).toHaveLength((200 + 10) * 2);
  expect(new Set(paths).size).toBe(paths.length);
});

it("画像を断られたら、そこで止まる", async () => {
  const put = vi.fn(async () => new Response(null, { status: 400 }));
  await expect(putImages(dataOf(1000, 0).memos, put)).rejects.toThrow("400");
  expect(put.mock.calls.length).toBeLessThan(100);
});
