import { expect, it, vi } from "vitest";
import { storageUsable } from "./storage-usable";

// 書いて消せる localStorage
function workingLocalStorage() {
  const items = new Map<string, string>();
  return {
    setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key),
    items,
  };
}

it("localStorage に書けて、IndexedDB があれば使える。確かめた跡は残さない", () => {
  const storage = workingLocalStorage();
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("indexedDB", {});
  expect(storageUsable()).toBe(true);
  expect(storage.items.size).toBe(0);
});

it("localStorage に書くと投げるなら(サイトのデータを止めている)、使えない", () => {
  vi.stubGlobal("localStorage", {
    setItem: () => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    },
    removeItem: () => {},
  });
  vi.stubGlobal("indexedDB", {});
  expect(storageUsable()).toBe(false);
});

it("localStorage を読むだけで投げるときも、使えない", () => {
  vi.stubGlobal("localStorage", undefined);
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get: () => {
      throw new DOMException("Access is denied", "SecurityError");
    },
  });
  vi.stubGlobal("indexedDB", {});
  expect(storageUsable()).toBe(false);
});

it.each([
  ["ない", undefined],
  ["null", null],
])("IndexedDB が%sなら、使えない", (_, indexedDB) => {
  vi.stubGlobal("localStorage", workingLocalStorage());
  vi.stubGlobal("indexedDB", indexedDB);
  expect(storageUsable()).toBe(false);
});
