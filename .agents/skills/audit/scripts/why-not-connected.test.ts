import { expect, it } from "vitest";
import { whyNotConnected } from "./why-not-connected.ts";

// 本物のエラーは、言葉のほかに code を持つ
const failure = (message: string, code: string | number, cause?: Error) =>
  Object.assign(new Error(message, { cause }), { code });

it.each([
  ["すぐ下にある", failure("other side closed", "UND_ERR_SOCKET"), "other side closed"],
  [
    "もう1つ奥にある",
    failure("Request was cancelled.", 0, failure("Proxy response (403)", "UND_ERR_ABORTED")),
    "Proxy response (403)",
  ],
  [
    "code だけの",
    Object.assign(new AggregateError([], ""), { code: "ECONNREFUSED" }),
    "ECONNREFUSED",
  ],
  ["fetch の言葉のほかにない", undefined, "fetch failed"],
])("%s理由を返す", (_, cause, reason) => {
  expect(whyNotConnected(new TypeError("fetch failed", { cause }))).toBe(reason);
});
