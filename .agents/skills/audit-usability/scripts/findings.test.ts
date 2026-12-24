import { beforeEach, expect, it, vi } from "vitest";
import { printedLines } from "../../audit/scripts/test/printed.ts";
import { Findings } from "./findings.ts";

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
});

it("同じ行をまとめ、出た所を3つまでと、残りの数を添える。何も出なかった題も 0 と出す", () => {
  const findings = new Findings(["Cut", "Small"]);
  findings.add("Cut", ["1か所", "1か所", "3か所", "4か所"], "a");
  for (const place of ["b", "c"]) findings.add("Cut", ["3か所", "4か所"], place);
  findings.add("Cut", ["4か所"], "d");
  findings.print();
  expect(printedLines()).toEqual([
    "Cut: 3",
    "1か所 (a)",
    "3か所 (a, b, c)",
    "4か所 (a, b, c and 1 more)",
    "Small: 0",
  ]);
});
