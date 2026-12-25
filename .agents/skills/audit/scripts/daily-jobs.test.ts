import { expect, it, vi } from "vitest";
import { runDailyJobs } from "./daily-jobs.ts";

const answer = (text: string, status = 200) => {
  const fetch = vi.fn(async () => new Response(text, { status }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

it("渡した時刻で、定期処理を動かす", async () => {
  const fetch = answer("ok");
  await runDailyJobs("http://localhost:1", 5);
  expect(fetch).toHaveBeenCalledWith("http://localhost:1/cdn-cgi/local/scheduled?time=5");
});

it("時刻を渡さなければ、今の時刻で動かす", async () => {
  vi.spyOn(Date, "now").mockReturnValue(7);
  const fetch = answer("ok");
  await runDailyJobs("http://localhost:1");
  expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/\?time=7$/));
});

it.each([
  ["定期処理が失敗した", "exception", 500],
  ["画面の HTML が返った(定期処理は動いていない)", "<!doctype html>", 200],
])("%sら、投げる", async (_, text, status) => {
  answer(text, status);
  await expect(runDailyJobs("http://localhost:1")).rejects.toThrow(`${status} ${text}`);
});
