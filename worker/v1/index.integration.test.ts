import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { app } from "../index";
import { currentBuild } from "../test/build";
import { signInCookie } from "../test/sign-in";

// 外部から使う API の入り口(/api/v1)。まだ操作がないため、通ったかは 404(知らない URL)で見る

const URL = "https://meep.test/api/v1/nothing";

function call(headers: Record<string, string> = {}): Promise<Response> {
  return exports.default.fetch(URL, { headers });
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

describe("専用トークン", () => {
  it("合っていれば通す", async () => {
    const res = await call(bearer(env.API_TOKEN));
    expect(res.status).toBe(404);
  });

  it("付いていなければ 401", async () => {
    const res = await call();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Unauthorized" });
    expect(res.headers.get("www-authenticate")).toMatch(/^Bearer/);
  });

  it("違えば 401", async () => {
    const res = await call(bearer(`${env.API_TOKEN}x`));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Unauthorized" });
  });

  it("トークンに使えない文字があれば、比べずに 400", async () => {
    const res = await call(bearer(`${env.API_TOKEN}!`));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid request" });
  });

  it("Bearer の形でなければ、ほかと同じ形の 400", async () => {
    const res = await call({ authorization: `Basic ${env.API_TOKEN}` });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid request" });
  });

  it("サーバーに専用トークンが入っていなければ、誰も通さない", async () => {
    const res = await app.request(
      "/api/v1/nothing",
      { headers: bearer("anything") },
      {
        ...env,
        API_TOKEN: "",
      },
    );
    expect(res.status).toBe(401);
  });
});

describe("画面用の API と分ける", () => {
  let cookie: string;
  beforeAll(async () => {
    cookie = await signInCookie();
  });

  it("サインインした端末の Cookie では通さない", async () => {
    const res = await call({ cookie });
    expect(res.status).toBe(401);
  });

  it("専用トークンでは、画面用の API は使えない", async () => {
    const res = await exports.default.fetch("https://meep.test/api/app/memos", {
      headers: { ...bearer(env.API_TOKEN), ...currentBuild },
    });
    expect(res.status).toBe(401);
  });
});
