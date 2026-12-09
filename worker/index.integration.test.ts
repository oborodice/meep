import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { app } from "./index";
import { loginCookie } from "./test/login";

let cookie: string;

// ログインして、端末トークンの Cookie を覚える
beforeAll(async () => {
  cookie = await loginCookie();
});

function call(path: string, init: RequestInit = {}): Promise<Response> {
  return exports.default.fetch(`https://jeep.test${path}`, init);
}

describe("エラーの返し方", () => {
  it("知らない URL は 404", async () => {
    const res = await call("/api/nothing", { headers: { cookie } });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Not Found" });
  });

  it("画面用の API は /api/app の下だけにあり、/api の直下では 404", async () => {
    const res = await call("/api/memos?since=0", { headers: { cookie } });
    expect(res.status).toBe(404);
  });

  it("知らないメソッドも 404", async () => {
    const res = await call("/api/app/memos", { method: "POST", headers: { cookie } });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Not Found" });
  });

  it("ログインしていなければ、値を確かめる前に 401(値が正しくなくても)", async () => {
    const res = await call("/api/app/memos/not-a-uuid", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body: 1 }),
    });
    expect(res.status).toBe(401);
  });

  it("JSON でも Content-Type が付いていなければ、ほかと同じ形の 400", async () => {
    const res = await call(`/api/app/memos/${crypto.randomUUID()}`, {
      method: "PUT",
      headers: { cookie },
      body: JSON.stringify({
        body: "本文",
        createdAt: 1,
        updatedAt: 1,
        trashedAt: null,
        categoryId: null,
      }),
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid request" });
  });

  it("JSON として読めない本文も、ほかと同じ形の 400 にし、記録に残す(本文は残さない)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const id = crypto.randomUUID();
    const res = await call(`/api/app/memos/${id}`, {
      method: "PUT",
      headers: { cookie, "content-type": "application/json" },
      body: "{bad",
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid request" });
    expect(warn).toHaveBeenCalledOnce();
    const logged = warn.mock.calls[0].join(" ");
    expect(logged).toContain(`PUT /api/app/memos/${id}`);
    expect(logged).not.toContain("{bad");
  });

  it("予期しないエラー(D1の障害等)は、記録に残し、中身を返さず 500", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    // 使うと失敗する D1。アプリはそのままに、渡す環境の D1 だけを差し替える
    // (call() で呼ぶ Worker は wrangler.jsonc どおりの D1 を使い、差し替えられないため、Hono のアプリを直接呼ぶ)
    const brokenDB = {
      prepare() {
        throw new Error("D1 is down: internal detail");
      },
    };
    const res = await app.request(
      "/api/app/auth/login",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ passphrase: env.PASSPHRASE }),
      },
      { ...env, DB: brokenDB },
    );
    expect(res.status).toBe(500);
    expect(await res.text()).toBe("Internal Server Error");
    expect(error).toHaveBeenCalledOnce();
    expect(String(error.mock.calls[0][0])).toContain("D1 is down");
  });
});

describe("/api/health", () => {
  it("ログインしなくても 200", async () => {
    const res = await call("/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});
