import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { currentBuild } from "../test/build";
import app from "./index";

// サインインせずに使えるのは、サインイン・サインアウトと、サインアウトした後にブラウザのキャッシュを消すのだけ
const PUBLIC = ["POST /auth/sign-in", "POST /auth/sign-out", "POST /auth/clear-cache"];

// 登録した API の全部(後から足したものも、ここに自動で入る)。
// Hono は、1つの API を、値の確かめ等の処理ごとに一覧に載せるため、重なりを除く
const routes = [
  ...new Set(
    app.routes
      .filter(({ method }) => method !== "ALL")
      .map(({ method, path }) => `${method} ${path}`),
  ),
].filter((route) => !PUBLIC.includes(route));

it("確かめる API が登録されている(一覧が空で、何も確かめずに通らないように)", () => {
  expect(routes).toContain("GET /memos");
});

it.each(routes)("%s は、サインインしていなければ 401(付け忘れがないように)", async (route) => {
  const [method, path] = route.split(" ") as [string, string];
  // パスの変わる所は、受け付ける形の値にする
  const url = path.replace(":id", crypto.randomUUID()).replace(":kind", "thumb");
  const res = await exports.default.fetch(`https://meep.test/api/app${url}`, {
    method,
    headers: currentBuild,
  });
  expect(res.status).toBe(401);
});
