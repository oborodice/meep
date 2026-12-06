import { describe, expect, it } from "vitest";
import { Collapsible } from "./collapsible.svelte";

describe("Collapsible", () => {
  it("長く、全文を出していないときだけ、折りたたむ", () => {
    const collapsible = new Collapsible(10);
    expect(collapsible.collapsed).toBe(false);
    collapsible.long = true;
    expect(collapsible.collapsed).toBe(true);
    collapsible.expand();
    expect(collapsible.collapsed).toBe(false);
  });
});
