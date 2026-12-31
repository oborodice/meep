// サーバのテストで、応答の形を確かめる補助
import { expect } from "vitest";

// 正しくない送られ方への応答(400 と短い文言だけ。worker/validate.ts の invalidRequest)か。
// 外部用の API(worker/v1/)のテストでは使わず、約束した形をそこに書く(画面用の応答に合わせてここを直しても、約束が破れれば落ちるように)
export async function expectInvalid(res: Response): Promise<void> {
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: "Invalid request" });
}
