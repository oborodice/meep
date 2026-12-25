import { DrizzleQueryError } from "drizzle-orm";
import { expect, it } from "vitest";
import { silenceErrors } from "#shared/test/console";
import { logFailure } from "./log-failure";

it("D1 の問い合わせの失敗は、どこの失敗か・問い合わせの文・D1 の理由だけを残す(渡した値は残さない)", () => {
  const error = silenceErrors();
  const reason = new Error("D1_ERROR: no such table: devices");
  logFailure(
    "Request failed",
    new DrizzleQueryError("select ? from devices", ["secret-hash"], reason),
  );
  expect(error.mock.calls).toEqual([
    ["Request failed: failed query: select ? from devices", reason],
  ]);
});

it("ほかの失敗は、どこの失敗かを添えて、そのまま残す", () => {
  const error = silenceErrors();
  const failure = new Error("R2 is down");
  logFailure("Daily job failed (images)", failure);
  expect(error.mock.calls).toEqual([["Daily job failed (images):", failure]]);
});
