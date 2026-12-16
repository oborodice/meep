import { OpenAPIHono } from "@hono/zod-openapi";
import { bearerAuth } from "hono/bearer-auth";
import type { AppEnv } from "../env";
import { sameSecret } from "../secret";
import memos from "./memos";

// 外部から使う API(/api/v1 の下)。ほかの道具が、専用トークン(API_TOKEN)を
// Authorization: Bearer で送って使う。外に約束した形のため、今ある操作の形は変えない(変えるなら版を分ける)
const app = new OpenAPIHono<AppEnv>();

// トークンがない・違うときの応答(画面用の API の 401 と同じ形)
const unauthorized = { message: { error: "Unauthorized" } };

// 専用トークンだけで通す(サインインした端末の Cookie では通さない)。
// サーバーに API_TOKEN が入っていなければ、誰も通さない(外部用を使っていないだけの、ふつうの状態のため、
// パスフレーズがないときのように投げず、断るだけにする)。
// bearerAuth は、英数字と ._~+/- (末尾の = は許す)以外の文字を含むトークンを、比べる前に 400 で断るため、
// API_TOKEN はその文字だけで作る
app.use(
  bearerAuth<AppEnv>({
    verifyToken: (token, c) => (c.env.API_TOKEN ? sameSecret(token, c.env.API_TOKEN) : false),
    noAuthenticationHeader: unauthorized,
    invalidToken: unauthorized,
  }),
);

// 仕様(openapi.yml)に、専用トークンの送り方を載せる
app.openAPIRegistry.registerComponent("securitySchemes", "apiToken", {
  type: "http",
  scheme: "bearer",
  description: "The API token (API_TOKEN on the server), sent as `Authorization: Bearer <token>`",
});

app.route("/memos", memos);

export default app;
