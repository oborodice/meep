import { env, exports } from "cloudflare:workers";
import { expect, it, vi } from "vitest";
import { BUILD_HEADER } from "#shared/build";
import worker from "../index";
import { currentBuild } from "../test/build";
import { signInCookie } from "../test/sign-in";
import app from "./index";

// サインインせずに使えるのは、サインインとサインアウトだけ
const PUBLIC = ["POST /auth/sign-in", "POST /auth/sign-out"];

// 登録した API の全部(後から足したものも、ここに自動で入る)。
// Hono は、1つの API を、値の確かめ等の処理ごとに一覧に載せるため、重なりを除く
const routes = [
  ...new Set(
    app.routes
      .filter(({ method }) => method !== "ALL")
      .map(({ method, path }) => `${method} ${path}`),
  ),
];

it("確かめる API が登録されている(一覧が空で、何も確かめずに通らないように)", () => {
  expect(routes).toContain("GET /changes");
});

// 一覧の1つに送るリクエスト
function request(route: string, headers: Record<string, string>): Request {
  const [method, path] = route.split(" ") as [string, string];
  // パスの変わる所は、受け付ける形の値にする
  const url = path.replace(":id", crypto.randomUUID()).replace(":kind", "thumb");
  return new Request(`https://meep.test/api/app${url}`, { method, headers });
}

it.each(routes.filter((route) => !PUBLIC.includes(route)))(
  "%s は、サインインしていなければ 401(付け忘れがないように)",
  async (route) => {
    const res = await exports.default.fetch(request(route, currentBuild));
    expect(res.status).toBe(401);
  },
);

// 最後の1つは、今はない送り方。404 ではなく 409 にする(古い画面に、新しい版にすればよいと伝わるように)
it.each([...routes, "PUT /memos/:id"])(
  "%s は、版の印が違えば、何よりも先に、D1 を使わずに 409(古い画面の送信を 400 で捨てさせず、書きもしないように)",
  async (route) => {
    // 版を後で確かめれば、Cookie があるため、先に D1 を使う(サインインだけは、本文がないため、その前に止まる)
    const headers = { [BUILD_HEADER]: "old-build", cookie: await signInCookie() };
    const prepare = vi.fn();
    const res = await worker.fetch(request(route, headers), { ...env, DB: { prepare } });
    expect(res.status).toBe(409);
    expect(prepare).not.toHaveBeenCalled();
  },
);
