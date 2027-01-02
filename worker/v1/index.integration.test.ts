import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";
import worker from "../index";
import { currentBuild } from "../test/build";
import { signInCookie } from "../test/sign-in";
import v1 from "./index";

// 外部から使う API の入り口(/api/v1)。操作によらないことを確かめるため、通ったかは 404(知らない URL)で見る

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

  it("Bearer の形でなければ、ほかと同じ形の 400 にし、理由を記録に残す(トークンは残さない)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await call({ authorization: `Basic ${env.API_TOKEN}` });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid request" });
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).toContain("Authorization");
    expect(logged).not.toContain(env.API_TOKEN);
  });

  it("サーバの専用トークンが空なら、誰も通さない", async () => {
    const res = await worker.fetch(
      new Request("https://meep.test/api/v1/nothing", { headers: bearer("anything") }),
      { ...env, API_TOKEN: "" },
    );
    expect(res.status).toBe(401);
  });
});

// 新しい操作が、クエリの形を書き忘れて(z.strictObject で受けずに)、知らない名前を黙って捨てないように
describe("知らないパラメータ", () => {
  const { paths = {} } = v1.getOpenAPI31Document({
    openapi: "3.1.0",
    info: { title: "", version: "" },
  });
  const operations = Object.entries(paths).flatMap(([path, methods]) =>
    Object.keys(methods ?? {}).map((method) => [method.toUpperCase(), path]),
  );

  // ほかの理由(必要な本文がない等)の 400 と取り違えないように、断った理由を記録で見る
  it.each(operations)("%s %s は 400 で断る", async (method, path) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const url = `https://meep.test/api/v1${path.replace(/\{\w+\}/g, crypto.randomUUID())}?unknown=1`;
    const res = await exports.default.fetch(url, { method, headers: bearer(env.API_TOKEN) });
    expect(res.status).toBe(400);
    expect(warn).toHaveBeenCalledWith(
      "Invalid request",
      expect.objectContaining({ where: "query" }),
      [expect.objectContaining({ code: "unrecognized_keys" })],
    );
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
    const res = await exports.default.fetch("https://meep.test/api/app/changes", {
      headers: { ...bearer(env.API_TOKEN), ...currentBuild },
    });
    expect(res.status).toBe(401);
  });
});
