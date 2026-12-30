import { createScheduledController } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";
import fileHeaders from "../public/_headers?raw";
import worker from "./index";
import { BUILD_HEADER } from "#shared/build";
import { silenceErrors } from "#shared/test/console";
import { currentBuild } from "./test/build";
import { upload } from "./test/images";
import { postSignIn, signInCookie } from "./test/sign-in";
import { expectInvalid } from "./test/responses";

let cookie: string;

// サインインして、端末トークンの Cookie を覚える
beforeAll(async () => {
  cookie = await signInCookie();
});

// 今の版の画面から呼ぶ(画面用の API は、版の印がないと 409 で断るため)
function call(
  path: string,
  init: Omit<RequestInit, "headers"> & { headers?: Record<string, string> } = {},
): Promise<Response> {
  return exports.default.fetch(`https://meep.test${path}`, {
    ...init,
    headers: { ...currentBuild, ...init.headers },
  });
}

// 使うと失敗する D1。Worker はそのままに、渡す環境の D1 だけを差し替える
// (call() で呼ぶと cloudflare.config.ts どおりの環境になり、差し替えられないため、Worker の fetch を直接呼ぶ)
const brokenDB = {
  prepare() {
    throw new Error("D1 is down: internal detail");
  },
};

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

  it("サインインしていなければ、値を確かめる前に 401(値が正しくなくても)", async () => {
    const res = await call("/api/app/memos/not-a-uuid", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body: 1 }),
    });
    expect(res.status).toBe(401);
  });

  it("JSON でも Content-Type が付いていなければ、ほかと同じ形の 400", async () => {
    const res = await call(`/api/app/memos/${crypto.randomUUID()}`, {
      method: "PATCH",
      headers: { cookie },
      body: JSON.stringify({
        body: "本文",
        createdAt: 1,
        updatedAt: 1,
        trashedAt: null,
        categoryId: null,
      }),
    });
    await expectInvalid(res);
  });

  it("JSON として読めない本文も、ほかと同じ形の 400 にし、記録に残す(本文は残さない)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const id = crypto.randomUUID();
    const res = await call(`/api/app/memos/${id}`, {
      method: "PATCH",
      headers: { cookie, "content-type": "application/json" },
      body: "{bad",
    });
    await expectInvalid(res);
    expect(warn).toHaveBeenCalledOnce();
    const logged = JSON.stringify(warn.mock.calls[0]);
    expect(warn.mock.calls[0].slice(1)).toEqual([
      { where: "request", method: "PATCH", path: `/api/app/memos/${id}` },
      expect.stringContaining("JSON"),
    ]);
    expect(logged).not.toContain("{bad");
  });

  it.each([
    [
      "画面用",
      () =>
        new Request("https://meep.test/api/app/auth/sign-in", {
          method: "POST",
          headers: { "content-type": "application/json", ...currentBuild },
          body: JSON.stringify({ passphrase: env.PASSPHRASE }),
        }),
    ],
    [
      "外部用",
      () =>
        new Request("https://meep.test/api/v1/memos", {
          headers: { authorization: `Bearer ${env.API_TOKEN}` },
        }),
    ],
  ])(
    "%sの API の予期しないエラー(D1の障害等)は、記録に残し、中身を返さず、ほかと同じ形の 500",
    async (_, request) => {
      const error = silenceErrors();
      const res = await worker.fetch(request(), { ...env, DB: brokenDB });
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: "Internal Server Error" });
      expect(error).toHaveBeenCalledOnce();
      expect(error.mock.calls[0].join(" ")).toContain("D1 is down");
    },
  );
});

// 本物の D1 で問い合わせを失敗させ、記録(console.error)に残るものを確かめる
describe("失敗の記録", () => {
  // 記録に残ったもの全部。エラーは、中の cause も含めて文言にする
  function recorded(calls: unknown[][]): string {
    const text = (value: unknown): string =>
      value instanceof Error ? `${value.message} ${text(value.cause)}` : String(value);
    return calls.flat().map(text).join("\n");
  }

  it("サインインの失敗には、問い合わせと D1 の理由を残し、端末トークンのハッシュ・User-Agent は残さない", async () => {
    const error = silenceErrors();
    // 端末の行を入れる問い合わせだけを失敗させる
    await env.DB.exec(
      "CREATE TRIGGER refuse_device BEFORE INSERT ON devices BEGIN SELECT RAISE(ABORT, 'device refused'); END",
    );
    onTestFinished(async () => {
      await env.DB.exec("DROP TRIGGER refuse_device");
    });
    const res = await postSignIn(
      { passphrase: env.PASSPHRASE },
      { "user-agent": "secret-user-agent" },
    );
    expect(res.status).toBe(500);
    const text = recorded(error.mock.calls);
    expect(text).toContain("Request failed");
    expect(text).toContain('insert into "devices"');
    expect(text).toContain("device refused");
    expect(text).not.toContain("secret-user-agent");
    expect(text).not.toMatch(/[0-9a-f]{64}/);
  });

  it("定期処理は、失敗したものを1つずつ、どれが・なぜ失敗したかを添えて残す", async () => {
    const error = silenceErrors();
    // 期限切れを探す問い合わせだけを、本物の D1 で失敗させる(ない表を読ませる)
    const DB = {
      prepare: (query: string) =>
        env.DB.prepare(query.includes("trashed_at") ? "SELECT ? FROM no_table" : query),
    } as unknown as D1Database;
    const IMAGES = {
      list: () => Promise.reject(new Error("R2 is down")),
    } as unknown as R2Bucket;
    await expect(
      worker.scheduled(createScheduledController(), { ...env, DB, IMAGES }),
    ).rejects.toThrow("Scheduled cleanup failed");
    expect(error.mock.calls.map((call) => recorded([call]))).toEqual([
      expect.stringMatching(/\(trash\)[^]*no such table: no_table/),
      expect.stringMatching(/\(images\)[^]*R2 is down/),
    ]);
    // Drizzle の文言をそのまま残すと、問い合わせに渡した値が付く
    expect(recorded(error.mock.calls)).not.toContain("params:");
  });
});

describe("ブラウザの守りの設定", () => {
  // 画面のファイルの、HTTPS だけでつながせる設定(API の応答と違うと、ブラウザが覚える長さが、最後の応答しだいになる)
  const fileHttpsOnly = /^ +Strict-Transport-Security: (max-age=\d+)$/m.exec(fileHeaders)?.[1];

  it.each([
    ["ふつうの応答", () => call("/api/health")],
    ["メモの受け取り", () => call("/api/app/memos?since=0", { headers: { cookie } })],
    [
      "外部用の API のメモ",
      () => call("/api/v1/memos", { headers: { authorization: `Bearer ${env.API_TOKEN}` } }),
    ],
    ["知らない URL(404)", () => call("/api/nothing")],
    ["サインインしていない(401)", () => call("/api/app/memos?since=0")],
    ["外部用の API のトークンがない(401)", () => call("/api/v1/memos")],
    ["版の印がない(409)", () => exports.default.fetch("https://meep.test/api/app/memos?since=0")],
    [
      "読めない本文(400)",
      () =>
        call(`/api/app/memos/${crypto.randomUUID()}`, {
          method: "PATCH",
          headers: { cookie, "content-type": "application/json" },
          body: "{",
        }),
    ],
    [
      "画像(R2 の中身をそのまま返す)",
      async () => {
        const id = crypto.randomUUID();
        await upload(id);
        return call(`/api/app/images/${id}/thumb`, { headers: { cookie } });
      },
    ],
    [
      "予期しないエラー(500)",
      async () => {
        silenceErrors();
        const request = new Request("https://meep.test/api/v1/memos", {
          headers: { authorization: `Bearer ${env.API_TOKEN}` },
        });
        const res = await worker.fetch(request, { ...env, DB: brokenDB });
        expect(res.status).toBe(500);
        return res;
      },
    ],
  ])(
    "%sにも、覚えさせない・種類を推測させない・参照元を伝えない・検索の結果に出さない・埋め込ませない・HTTPS だけでつながせる設定を付ける",
    async (_, send) => {
      const res = await send();
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(res.headers.get("referrer-policy")).toBe("no-referrer");
      expect(res.headers.get("x-robots-tag")).toBe("noindex");
      expect(res.headers.get("content-security-policy")).toBe("frame-ancestors 'none'");
      expect(res.headers.get("strict-transport-security")).toBe(fileHttpsOnly);
    },
  );
});

describe("版の印(画面が古いか)", () => {
  it("画面用の API は、版の印が違えば、サインインや中身の確かめより先に 409(古い画面の送信を 400 で捨てさせないため)", async () => {
    const res = await exports.default.fetch(`https://meep.test/api/app/memos/not-a-uuid`, {
      method: "PATCH",
      headers: { [BUILD_HEADER]: "old-build", "content-type": "application/json" },
      body: "{bad",
    });
    expect(res.status).toBe(409);
  });

  // 前の版の画面は、メモを PUT で送る。404 だと、送り直しても直らないとして捨てられてしまう
  it("今はない送り方(前の版のメモの PUT)でも、版の印が違えば 409", async () => {
    const res = await exports.default.fetch(
      `https://meep.test/api/app/memos/${crypto.randomUUID()}`,
      {
        method: "PUT",
        headers: { [BUILD_HEADER]: "old-build", "content-type": "application/json" },
        body: "{}",
      },
    );
    expect(res.status).toBe(409);
  });

  it("サインインも、版の印が違えば 409", async () => {
    const res = await exports.default.fetch("https://meep.test/api/app/auth/sign-in", {
      method: "POST",
      headers: { [BUILD_HEADER]: "old-build", "content-type": "application/json" },
      body: JSON.stringify({ passphrase: env.PASSPHRASE }),
    });
    expect(res.status).toBe(409);
  });
});

describe("/api/health", () => {
  it("サインインしなくても、版の印がなくても 200(画面用の API ではないため)", async () => {
    const res = await exports.default.fetch("https://meep.test/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});
