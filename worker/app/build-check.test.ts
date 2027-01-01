import { Hono } from "hono";
import { expect, it } from "vitest";
import { BUILD_HEADER } from "#shared/build";
import type { AppEnv } from "../env";
import { currentBuild } from "../test/build";
import { requireCurrentBuild } from "./build-check";

// 版の印を確かめる所だけを、空の API に付けて確かめる(テストの版の印は test-build。vitest.config.ts)。
// 画面用の API に付いていることは、worker/app/index.integration.test.ts で確かめる
const app = new Hono<AppEnv>().use(requireCurrentBuild).get("/", (c) => c.body(null, 204));

it("版の印がこのサーバと同じなら、通す", async () => {
  const res = await app.request("/", { headers: currentBuild });
  expect(res.status).toBe(204);
});

it.each([
  ["違えば", { [BUILD_HEADER]: "old-build" }],
  ["付いていなければ(印を送らない古い画面)", {}],
])("版の印が%s、409 で断る", async (_, headers) => {
  const res = await app.request("/", { headers });
  expect(res.status).toBe(409);
  expect(await res.json()).toEqual({ error: "Outdated" });
});
