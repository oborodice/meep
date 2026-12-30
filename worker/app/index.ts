import { Hono } from "hono";
import type { AppEnv } from "../env";
import auth, { requireDevice } from "./auth";
import { requireCurrentBuild } from "./build-check";
import categories from "./categories";
import changes from "./changes";
import images from "./images";
import memos from "./memos";

// 画面用の API(/api/app の下)。今の版の画面からだけ受け付け(build-check.ts)、
// サインインした端末の Cookie で守る(auth.ts の requireDevice。サインイン・サインアウトそのものは除く)。
// 守るのはここで1回だけ付ける(API のファイルを足したときに、付け忘れないように)。
// 画面と一緒に変えてよい(外に約束した形ではない。外部用は ../v1)
const app = new Hono<AppEnv>();
// 古い画面は、ほかの何よりも先に断る(build-check.ts)
app.use(requireCurrentBuild);
app.route("/auth", auth);
// ここより後に登録する API は、どれもサインインした端末からだけ使える(Hono では、付ける前に登録した /auth には効かない)
app.use(requireDevice);
app.route("/changes", changes);
app.route("/memos", memos);
app.route("/categories", categories);
app.route("/images", images);

export default app;
