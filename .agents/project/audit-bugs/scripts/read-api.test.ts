import type { Page } from "playwright";
import { expect, it, vi } from "vitest";
import { readApi } from "./read-api.ts";

// http://localhost:4600/trash を開いているタブ。API には、この番号と中身で答える
function tabWith(status: number, body: string) {
  const get = vi.fn(async (_url: string, _options: unknown) => ({
    ok: () => status === 200,
    status: () => status,
    text: async () => body,
    json: async () => JSON.parse(body),
  }));
  const tab = { url: () => "http://localhost:4600/trash", request: { get } } as unknown as Page;
  return { tab, get };
}

it("外部用の API を、手元の鍵を付けて読む", async () => {
  const { tab, get } = tabWith(200, '{"memos":[]}');
  expect(await readApi(tab, "memos?category=c1")).toEqual({ memos: [] });
  expect(get).toHaveBeenCalledWith("http://localhost:4600/api/v1/memos?category=c1", {
    headers: { authorization: "Bearer local" },
  });
});

it("API が断ったら、理由と一緒に投げる", async () => {
  await expect(readApi(tabWith(401, "Unauthorized").tab)).rejects.toThrow("401 Unauthorized");
});
