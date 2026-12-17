import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppliedChanges } from "#shared/db";
import { stubBrowser, type Browser } from "../../test/browser";
import { connectOtherTabs } from "./other-tabs";

type Item = { id: string };
const changes = (saved: Item[], deleted: string[] = []): AppliedChanges<Item> => ({
  saved,
  deleted,
});

let browser: Browser;
beforeEach(() => {
  browser = stubBrowser();
});

it("ほかのタブからの知らせを、渡した処理で出す", () => {
  const apply = vi.fn();
  connectOtherTabs<Item>("test", apply);
  browser.otherTabs.send(changes([{ id: "a" }]));
  expect(apply).toHaveBeenCalledExactlyOnceWith(changes([{ id: "a" }]));
});

describe("notify", () => {
  it("変更をほかのタブに知らせる(このタブには出さない)", () => {
    const apply = vi.fn();
    const otherTabs = connectOtherTabs<Item>("test", apply);
    otherTabs.notify(changes([], ["a"]));
    expect(browser.otherTabs.posted).toEqual([changes([], ["a"])]);
    expect(apply).not.toHaveBeenCalled();
  });

  it("変更がなければ知らせない", () => {
    connectOtherTabs<Item>("test", vi.fn()).notify(changes([]));
    expect(browser.otherTabs.posted).toEqual([]);
  });
});

describe("received", () => {
  it("サーバから受け取った変更を、このタブに出し、ほかのタブにも知らせる", () => {
    const apply = vi.fn();
    connectOtherTabs<Item>("test", apply).received(changes([{ id: "a" }]));
    expect(apply).toHaveBeenCalledExactlyOnceWith(changes([{ id: "a" }]));
    expect(browser.otherTabs.posted).toEqual([changes([{ id: "a" }])]);
  });

  it("変更がなければ、出すだけで知らせない", () => {
    const apply = vi.fn();
    connectOtherTabs<Item>("test", apply).received(changes([]));
    expect(apply).toHaveBeenCalledOnce();
    expect(browser.otherTabs.posted).toEqual([]);
  });
});
