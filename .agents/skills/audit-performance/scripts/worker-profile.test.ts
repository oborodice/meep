import { expect, it } from "vitest";
import { cpuTimeOf } from "./worker-profile.ts";

const node = (id: number, functionName: string) => ({ id, callFrame: { functionName } });

it("何もしていない間と、間の空いた所(待っていた間)を除いて、処理をしていた時間を、関数の名前ごとに合わせる", () => {
  const { ms, functions } = cpuTimeOf({
    nodes: [node(1, "(idle)"), node(2, "parse"), node(3, "parse"), node(4, "(garbage collector)")],
    samples: [1, 2, 3, 1, 4, 2],
    timeDeltas: [9000, 100, 200, 5000, 700, 50_000],
  });
  expect(ms).toBeCloseTo(3);
  expect(functions.get("parse")).toBeCloseTo(2.3);
  expect(functions.get("(garbage collector)")).toBeCloseTo(0.7);
});

it("間の長さの上限は、測る相手に合わせて変えられる", () => {
  const profile = { nodes: [node(1, "parse")], samples: [1], timeDeltas: [5400] };
  expect(cpuTimeOf(profile, Infinity).ms).toBeCloseTo(5.4);
});

it("名前のない関数もまとめて数え、時刻が前に戻った分は0とする", () => {
  const { ms, functions } = cpuTimeOf({
    nodes: [node(1, "")],
    samples: [1, 1],
    timeDeltas: [-50, 100],
  });
  expect(ms).toBeCloseTo(0.1);
  expect(functions.get("(anonymous)")).toBeCloseTo(0.1);
});
