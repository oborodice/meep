import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import auth from "./auth";
import categories from "./categories";
import images from "./images";
import type { AppEnv } from "./env";
import memos from "./memos";
import { purgeOrphanImages } from "./image-cleanup";
import { purgeExpiredTrash } from "./trash";
import { invalidRequest } from "./validate";
import v1 from "./v1";

// テストから、環境を差し替えて直接呼べるように、Hono のアプリも出す
export const app = new Hono<AppEnv>().basePath("/api");

// D1 を Drizzle で使えるようにし、各処理に c.var.db で渡す
app.use(async (c, next) => {
  c.set("db", drizzle(c.env.DB));
  await next();
});

// 画面用の API(/api/app の下)。ログインした端末の Cookie で守る。画面と一緒に変えてよい(外に約束した形ではない)
const appApi = new Hono<AppEnv>();
appApi.route("/auth", auth);
appApi.route("/memos", memos);
appApi.route("/categories", categories);
appApi.route("/images", images);

// 動いているかの確かめ(ログインなし。画面用でも外部用でもない)
app.get("/health", (c) => c.json({ ok: true }));
app.route("/app", appApi);
app.route("/v1", v1);

// 知らない URL と、各 API の「ない」(c.notFound())の応答
app.notFound((c) => c.json({ error: "Not Found" }, 404));

// Hono が自分で投げる 400(JSON として読めない本文等)も、invalidRequest で返し、記録に残す。
// Hono の文言には送られてきた値が入らないため、記録に残しても本文は漏れない。
// それ以外のエラーは、Hono の既定と同じに扱う(HTTPException はその応答を返し、ほかは記録して 500)
app.onError((err, c) => {
  if (err instanceof HTTPException) {
    if (err.status !== 400) return err.getResponse();
    return invalidRequest(c, "request", err.message);
  }
  console.error(err);
  return c.text("Internal Server Error", 500);
});

export default {
  fetch: app.fetch,
  // 定期処理(wrangler.jsonc の triggers)。ゴミ箱の期限切れを消し、その後で、どのメモにも付いていない画像を消す
  async scheduled(controller, env) {
    const db = drizzle(env.DB);
    await purgeExpiredTrash(db, controller.scheduledTime);
    await purgeOrphanImages(db, env.IMAGES, controller.scheduledTime);
  },
} satisfies ExportedHandler<Env>;
