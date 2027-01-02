import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { idParam, memoImage, since, timestamp, validate } from "./validate";

// 確かめるための小さなアプリ。名前は3文字まで
const app = new Hono().post(
  "/names",
  validate("json", z.object({ name: z.string().max(3) })),
  (c) => c.json({ name: c.req.valid("json").name }),
);

// パスの一部を確かめるための小さなアプリ
const idApp = new Hono().get("/names/:id", validate("param", idParam), (c) => c.body(null, 204));

// 知らない名前を断る形で、クエリを確かめるための小さなアプリ
const strictApp = new Hono().get("/names", validate("query", z.strictObject({})), (c) =>
  c.body(null, 204),
);

function post(body: unknown) {
  return app.request("/names", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("validate", () => {
  it("正しい値は、確かめた値として次に渡す", async () => {
    const res = await post({ name: "abc" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ name: "abc" });
  });

  it("正しくない値には、400 と短い文言だけを返す", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await post({ name: "too long" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid request" });
  });

  it("記録には、どこで何が合わなかったかを残す", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await post({ name: "too long" });
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]).toEqual([
      "Invalid request",
      {
        where: "json",
        method: "POST",
        path: "/names",
      },
      [expect.objectContaining({ path: ["name"], code: "too_big", maximum: 3 })],
    ]);
  });

  it("記録には、送られてきた値を残さない(パスフレーズ・本文が残らないように)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await post({ name: "secret-passphrase" });
    expect(JSON.stringify(warn.mock.calls)).not.toContain("secret-passphrase");
  });

  it("知らない名前は、あったことだけを記録に残し、名前は残さない(名前も、送る側が決められるため)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await strictApp.request("/names?secret-passphrase=1");
    expect(res.status).toBe(400);
    expect(warn.mock.calls[0][2]).toEqual([{ code: "unrecognized_keys", path: [] }]);
  });

  it("記録に残すパスは、% の形のまま(改行や端末の制御文字を、記録に出させないように)で、? より後は残さない", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await idApp.request("/names/a%0Ab%1B%5B31m%C2%9B?q=secret");
    expect(res.status).toBe(400);
    expect(warn.mock.calls[0][1]).toMatchObject({ path: "/names/a%0Ab%1B%5B31m%C2%9B" });
  });
});

// メモとカテゴリの API で共通に使う値の決まり。API の側のテストは、それぞれの項目にこの決まりを使っているかだけを、正しくない値1つで確かめる
describe("共通の値の決まり", () => {
  const ok = (schema: z.ZodType, value: unknown) => schema.safeParse(value).success;

  it.each([
    ["0", 0, true],
    ["正の整数", 1_700_000_000_000, true],
    ["負の数", -1, false],
    ["小数", 1.5, false],
    ["文字", "1", false],
    ["ない", undefined, false],
  ])("時刻(timestamp): %s → %s", (_, value, expected) => {
    expect(ok(timestamp, value)).toBe(expected);
  });

  it.each([
    ["UUID", "00000000-0000-4000-8000-000000000001", true],
    ["UUID でない", "not-a-uuid", false],
  ])("ID(idParam): %s → %s", (_, id, expected) => {
    expect(ok(idParam, { id })).toBe(expected);
  });

  const image = {
    id: "00000000-0000-4000-8000-000000000001",
    width: 1,
    height: 1,
    type: "image/webp",
  };

  it("画像(memoImage): 正しい1枚は受け付ける(幅と高さは1から)", () => {
    expect(ok(memoImage, image)).toBe(true);
  });

  it.each([
    ["id", "UUID でない", "not-a-uuid"],
    ["id", "ない", undefined],
    ["width", "0", 0],
    ["width", "小数", 1.5],
    ["width", "文字", "1"],
    ["width", "ない", undefined],
    ["height", "0", 0],
    ["height", "小数", 1.5],
    ["height", "文字", "1"],
    ["height", "ない", undefined],
    ["type", "JPEG", "image/jpeg"],
    ["type", "PNG", "image/png"],
    ["type", "ない", undefined],
  ])("画像(memoImage): %s が%sなら受け付けない", (key, _, value) => {
    expect(ok(memoImage, { ...image, [key]: value })).toBe(false);
  });

  // 決めた動き。数字に直す処理が空の文字を 0 にするため、初めからになる(害はないため、そのままにする)
  it.each([
    ["ない", undefined, 0],
    ["空", "", 0],
    ["数字", "5", 5],
  ])("差分の since: %sなら %s から", (_, sent, expected) => {
    expect(since.parse(sent)).toBe(expected);
  });

  it.each([
    ["数字でない", "abc"],
    ["負の数", "-1"],
    ["小数", "1.5"],
  ])("差分の since: %sなら受け付けない", (_, sent) => {
    expect(ok(since, sent)).toBe(false);
  });
});
