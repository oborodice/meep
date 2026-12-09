import { Hono } from "hono";
import type { AppEnv } from "../env";
import auth from "./auth";
import categories from "./categories";
import images from "./images";
import memos from "./memos";

// 画面用の API(/api/app の下)。ログインした端末の Cookie で守る(auth.ts の requireDevice。ログインそのものは除く)。
// 画面と一緒に変えてよい(外に約束した形ではない。外部用は ../v1)
const app = new Hono<AppEnv>();
app.route("/auth", auth);
app.route("/memos", memos);
app.route("/categories", categories);
app.route("/images", images);

export default app;
