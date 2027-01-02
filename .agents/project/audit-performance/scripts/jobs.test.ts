import { expect, it, vi } from "vitest";
import { requests } from "./jobs.ts";
import { dataOf } from "./large-data.ts";

vi.mock("../../audit/scripts/signed-in-headers.ts", () => ({ signedInHeaders: async () => ({}) }));

// answer は、サインインの後に頼まれたものに答える
async function jobsWith(answer: () => Response) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => answer()),
  );
  const jobs = await requests("http://localhost:1", dataOf(20, 0));
  return { first: jobs[0]!, daily: jobs.at(-1)! };
}

it("断られたリクエストは、測ったことにせずに投げる", async () => {
  const { first } = await jobsWith(() => new Response("no", { status: 500 }));
  await expect(first.run(0)).rejects.toThrow(`${first.name}: 500 no`);
});

it("定期処理は、画面の index.html が 200 で返ったら、動いたことにせずに投げる。毎回、次の日にする", async () => {
  const html = await jobsWith(() => new Response("<!doctype html>"));
  await expect(html.daily.run(0)).rejects.toThrow("The daily jobs failed: <!doctype html>");
  const { daily } = await jobsWith(() => new Response("ok"));
  for (const n of [0, 1]) await daily.run(n);
  const times = vi
    .mocked(fetch)
    .mock.calls.map(([url]) => Number(/time=(\d+)/.exec(String(url))![1]));
  expect(times[1]! - times[0]!).toBe(24 * 60 * 60 * 1000);
});
