import { vi } from "vitest";

// 置き場所(store)の行を全部読むのを始めたところで、act を1度呼ぶ(読んでいる間に、ほかで変わったとき)
export function whenReadingAll(
  store: "memos" | "categories" | "outbox" | "meta",
  act: () => void,
): void {
  const { getAll } = IDBObjectStore.prototype;
  const spy = vi.spyOn(IDBObjectStore.prototype, "getAll");
  spy.mockImplementation(function (this: IDBObjectStore, ...args) {
    const reading = getAll.apply(this, args);
    if (this.name === store) {
      spy.mockRestore();
      act();
    }
    return reading;
  });
}
