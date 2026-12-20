// 結合テストで使う、テストごとに分けたロック(Web Locks)
import { expect } from "vitest";

// 差し替える前の、本物のロック
const { locks } = navigator;

// ロックの名前の頭に、テストの名前を付ける(同じテストのタブ同士は、同じロックになる)。
// 本物のロックは同じプロセスに残り、前のテストが持ったまま終わったロックを、後のテストが待たないように
export const testLocks = {
  request: (name: string, ...rest: unknown[]) =>
    (locks.request as (...args: unknown[]) => Promise<unknown>)(
      `${expect.getState().currentTestName}:${name}`,
      ...rest,
    ),
  // このテストのロックだけを、頭に付けた名前を外して返す
  query: async (): Promise<LockManagerSnapshot> => {
    const prefix = `${expect.getState().currentTestName}:`;
    const { held = [], pending = [] } = await locks.query();
    const ofTest = (list: LockInfo[]) =>
      list.flatMap((lock) =>
        lock.name?.startsWith(prefix) ? [{ ...lock, name: lock.name.slice(prefix.length) }] : [],
      );
    return { held: ofTest(held), pending: ofTest(pending) };
  },
};
