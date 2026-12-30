import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { APP_API } from "#shared/api";
import { DAY_MS, SECOND_MS } from "#shared/time";
import appApi from "./app";
import type { AppEnv } from "./env";
import { purgeOrphanImages } from "./image-cleanup";
import { logFailure } from "./log-failure";
import { purgeExpiredTrash } from "./trash";
import { invalidRequest } from "./validate";
import v1 from "./v1";

const app = new Hono<AppEnv>();

// HTTPS で開いたブラウザが、その後も HTTPS だけでつなぐ長さ(秒)。
// ブラウザは最後に受け取った長さを覚えるため、public/_headers と同じにする
const HTTPS_ONLY_SECONDS = (365 * DAY_MS) / SECOND_MS;

// どの応答にも付ける、ブラウザの守りの設定(画面のファイルの分は public/_headers)。
// ブラウザにも、途中の中継にも覚えさせない(メモも画像も、端末での置き場所を端末の保存だけにし、サインアウトで残らず消せるように)。
// ファイルの種類を中身から推測させない(画像のつもりの中身を、スクリプトとして動かされないように)。参照元を伝えない。
// 検索エンジンの結果に出さない。ほかのサイトに埋め込ませない。次からは HTTPS だけでつながせる(どれも画面のファイルと揃える)
app.use("/api/*", async (c, next) => {
  await next();
  c.header("Cache-Control", "private, no-store");
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "no-referrer");
  c.header("X-Robots-Tag", "noindex");
  c.header("Content-Security-Policy", "frame-ancestors 'none'");
  c.header("Strict-Transport-Security", `max-age=${HTTPS_ONLY_SECONDS}`);
});

// D1 を Drizzle で使えるようにし、各処理に c.var.db で渡す
app.use("/api/*", async (c, next) => {
  c.set("db", drizzle(c.env.DB));
  await next();
});

// 動いているかの確かめ(サインインなし。画面用でも外部用でもない)
app.get("/api/health", (c) => c.json({ ok: true }));
app.route(APP_API, appApi);
app.route("/api/v1", v1);

// 知らない URL と、各 API の「ない」(c.notFound())の応答
app.notFound((c) => c.json({ error: "Not Found" }, 404));

// Hono が自分で投げる 400(JSON として読めない本文等)も、invalidRequest で返し、記録に残す。
// Hono の文言には送られてきた値が入らないため、記録に残しても本文は漏れない。
// 文言が空なのは、専用トークンの確かめ(v1/index.ts の bearerAuth)が、Authorization の形がおかしいと断ったとき。
// それ以外のエラーは、Hono の既定と同じに扱う(HTTPException はその応答を返し、ほかは記録して 500)。
// 500 も、ほかの失敗と同じ形の JSON で返す
app.onError((err, c) => {
  if (err instanceof HTTPException) {
    if (err.status !== 400) return err.getResponse();
    return invalidRequest(c, "request", err.message || "malformed Authorization header");
  }
  logFailure("Request failed", err);
  return c.json({ error: "Internal Server Error" }, 500);
});

export default {
  fetch: app.fetch,
  // 定期処理(cloudflare.config.ts の triggers)。ゴミ箱の期限切れを消し、その後で、どのメモにも付いていない画像を片付ける
  // (期限切れのメモの画像も、同じ回から日数を数えられるように)。片方が失敗しても、もう片方は行う。失敗は最後にまとめて投げる
  // (定期処理の失敗として、Cloudflare の記録に残すため。まとめた中の失敗は記録に残らないため、起きたときに1つずつ残す)。
  // 処理を足すときは、そのファイルを .oxlintrc.json の、定期処理の files と regex の両方にも足す
  async scheduled(controller, env) {
    const db = drizzle(env.DB);
    const time = controller.scheduledTime;
    const errors: unknown[] = [];
    const keep = (job: string) => (error: unknown) => {
      logFailure(`Daily job failed (${job})`, error);
      errors.push(error);
    };
    await purgeExpiredTrash(db, time).catch(keep("trash"));
    await purgeOrphanImages(db, env.IMAGES, time).catch(keep("images"));
    if (errors.length > 0) throw new AggregateError(errors, "Scheduled cleanup failed");
  },
} satisfies ExportedHandler<Env>;
