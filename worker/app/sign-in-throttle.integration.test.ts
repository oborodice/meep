import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { beforeEach, describe, expect, it } from "vitest";
import { MINUTE_MS, SECOND_MS } from "#shared/time";
import { signInAttempts } from "../schema";
import { ALL_LIMIT, releaseAttempt, SOURCE_LIMIT, takeAttempt } from "./sign-in-throttle";
import { ALL_SOURCES } from "./source-key";

// 本物の D1 で、サインインの失敗の数え方を確かめる

const db = drizzle(env.DB);
const T0 = 1_000_000_000_000;

// サインインの1回を、auth.ts と同じ順でまねる(枠を取り、合っていれば返す)。止めていれば、受け付けるまでの残り(ミリ秒)を返す
async function attempt(
  source: string,
  { at = T0, correct = false }: { at?: number; correct?: boolean } = {},
): Promise<number | "checked"> {
  const taken = await takeAttempt(db, source, at);
  if ("lockRemaining" in taken) return taken.lockRemaining;
  if (correct) await releaseAttempt(db, source, taken, at);
  return "checked";
}

// 外れを続けて送る(どれも、止められずに比べられること)
async function fail(times: number, source: string, at = T0): Promise<void> {
  for (let i = 0; i < times; i++) expect(await attempt(source, { at })).toBe("checked");
}

// 10の送り元から5回ずつ、全体で50回外す前の、49回まで外す
async function fail49(at = T0): Promise<void> {
  for (let i = 1; i <= 9; i++) await fail(5, `203.0.113.${i}`, at);
  await fail(4, "203.0.113.10", at);
}

// 失敗の数はD1に残り、このファイルのテスト同士で共有されるため、テストごとに消す
beforeEach(async () => {
  await db.delete(signInAttempts);
});

describe("送り元ごと", () => {
  it("5回続けて失敗したら、その送り元を15分止める(合っていても比べない)", async () => {
    await fail(5, "a");
    expect(await attempt("a", { correct: true })).toBe(SOURCE_LIMIT.ms);
    expect(await attempt("a", { at: T0 + SOURCE_LIMIT.ms - 1 })).toBe(SECOND_MS);
  });

  it("止めるのは、その送り元だけ(他人が外しても、持ち主は別の送り元からサインインできる)", async () => {
    await fail(5, "a");
    expect(await attempt("b", { correct: true })).toBe("checked");
  });

  it("止めている間の試みは、失敗に数えない。期限が過ぎたら数え直す", async () => {
    await fail(5, "a");
    expect(await attempt("a", { at: T0 + 10 * MINUTE_MS })).toBe(SOURCE_LIMIT.ms - 10 * MINUTE_MS);
    // 止めている間の1回を数えていれば(最後の失敗の時刻が延びて)、4回の失敗の後で止まる
    await fail(4, "a", T0 + SOURCE_LIMIT.ms);
    expect(await attempt("a", { at: T0 + SOURCE_LIMIT.ms, correct: true })).toBe("checked");
  });

  it("前の失敗から15分空いたら、数え直す", async () => {
    await fail(4, "a");
    await fail(4, "a", T0 + SOURCE_LIMIT.ms);
    expect(await attempt("a", { at: T0 + SOURCE_LIMIT.ms, correct: true })).toBe("checked");
  });

  it("15分足りなければ、数え直さない", async () => {
    await fail(4, "a");
    await fail(1, "a", T0 + SOURCE_LIMIT.ms - 1);
    expect(await attempt("a", { at: T0 + SOURCE_LIMIT.ms - 1 })).toBeGreaterThan(0);
  });

  it("合っていたら数え直す(5回目に合っていても止めない)", async () => {
    await fail(4, "a");
    expect(await attempt("a", { correct: true })).toBe("checked");
    await fail(4, "a");
    expect(await attempt("a", { correct: true })).toBe("checked");
  });
});

describe("全体", () => {
  it("送り元によらず50回続けて失敗したら、どの送り元も1時間止める(いくつもの送り元から試されても止める)", async () => {
    await fail49();
    await fail(1, "b");
    expect(await attempt("c", { correct: true })).toBe(ALL_LIMIT.ms);
  });

  it("前の失敗から1時間空いたら、数え直す(送り元より長く覚える)", async () => {
    await fail49();
    await fail(1, "b", T0 + ALL_LIMIT.ms);
    expect(await attempt("c", { at: T0 + ALL_LIMIT.ms, correct: true })).toBe("checked");
  });

  it("1時間足りなければ、数え直さない", async () => {
    await fail49();
    await fail(1, "b", T0 + ALL_LIMIT.ms - 1);
    expect(await attempt("c", { at: T0 + ALL_LIMIT.ms - 1 })).toBeGreaterThan(0);
  });

  it("合っていても、ほかの送り元からの失敗は消さない(持ち主のサインインで、試せる数が増えないように。合っていた1回も数えない)", async () => {
    for (let i = 1; i <= 9; i++) await fail(5, `203.0.113.${i}`);
    await fail(3, "203.0.113.10");
    expect(await attempt("b", { correct: true })).toBe("checked");
    // 48回の失敗が残っているので、あと2回で止まる
    await fail(2, "c");
    expect(await attempt("d")).toBe(ALL_LIMIT.ms);
  });

  it("合っていても、前の失敗から1時間空いたら、数え直す(持ち主のサインインで、前からの失敗を延ばさない)", async () => {
    await fail49();
    expect(await attempt("b", { at: T0 + 30 * MINUTE_MS, correct: true })).toBe("checked");
    await fail(1, "c", T0 + ALL_LIMIT.ms);
    expect(await attempt("d", { at: T0 + ALL_LIMIT.ms })).toBe("checked");
  });

  it("50回目に合っていたら、止めない", async () => {
    await fail49();
    expect(await attempt("b", { correct: true })).toBe("checked");
    expect(await attempt("c")).toBe("checked");
  });
});

it("同時に送られても、比べるのは5回までで、残りは止める(読んでから書くまでに、すり抜けないように)", async () => {
  const results = await Promise.all(Array.from({ length: 20 }, () => attempt("a")));
  expect(results.filter((result) => result === "checked")).toHaveLength(5);
});

it("比べている間に、ほかの送り元からの失敗で止めたら、合っていても、その止めは残す(自分の枠で止めたときだけ、やめる)", async () => {
  const taken = await takeAttempt(db, "a", T0);
  if ("lockRemaining" in taken) throw new Error("a should not be locked");
  await fail49();
  await releaseAttempt(db, "a", taken, T0);
  expect(await attempt("b")).toBe(ALL_LIMIT.ms);
});

it("15分失敗のない送り元の行は、次の試みで消す(行を溜めない。止めている送り元は、期限まで残す)", async () => {
  await fail(1, "a");
  await fail(5, "b", T0 + 1);
  await attempt("c", { at: T0 + SOURCE_LIMIT.ms, correct: true });
  const keys = (await db.select({ key: signInAttempts.key }).from(signInAttempts)).map(
    ({ key }) => key,
  );
  expect(keys.sort()).toEqual([ALL_SOURCES, "b", "c"].sort());
});
