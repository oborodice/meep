import { createMiddleware } from "hono/factory";
import { BUILD_HEADER, BUILD_ID, OUTDATED_STATUS } from "#shared/build";
import type { AppEnv } from "../env";

// 画面の版の印(shared/build.ts)が、このサーバの版と同じかを確かめ、違えば(送ってこない古い画面も)409 で断る。
// 画面用の API の、サインイン・中身の確かめより先に置く(古い画面の送信が 400 で断られ、送信待ちから捨てられないように)
export const requireCurrentBuild = createMiddleware<AppEnv>(async (c, next) => {
  if (c.req.header(BUILD_HEADER) !== BUILD_ID)
    return c.json({ error: "Outdated" }, OUTDATED_STATUS);
  await next();
});
