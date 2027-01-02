import { beforeEach, expect, it, vi } from "vitest";
import { printedLines } from "../../audit/scripts/test/printed.ts";
import { Findings } from "./findings.ts";

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
});

it("同じ行をまとめ、出た所の全部を、状態ごとに幅を並べて添える。何も出なかった題も 0 と出す", () => {
  const findings = new Findings(["Cut", "Small"]);
  findings.add("Cut", ["1か所", "1か所", "4か所"], "menu", 320);
  findings.add("Cut", ["4か所"], "menu", 390);
  for (const state of ["trash", "viewer"]) findings.add("Cut", ["4か所"], state, 320);
  findings.print();
  expect(printedLines()).toEqual([
    "Cut: 2",
    "1か所 (menu 320)",
    "4か所 (menu 320/390, trash 320, viewer 320)",
    "Small: 0",
  ]);
});
