// サーバのテストで、応答の形を確かめる補助
import { expect } from "vitest";

// 正しくない送られ方への応答(400 と短い文言だけ。worker/validate.ts の invalidRequest)か
export async function expectInvalid(res: Response): Promise<void> {
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: "Invalid request" });
}
