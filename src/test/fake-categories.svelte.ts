// ブラウザのテストで、カテゴリの状態(src/lib/categories/categories.svelte.ts)の代わりに使う。
// 本物と同じく、値を変えると画面に伝わる($state)。端末の保存・送信はしない(src/lib/categories/categories.integration.test.ts で確かめている)
import { vi } from "vitest";
import type { Category } from "#shared/category";
import type { categories } from "../lib/categories/categories.svelte";
import { resetMocks } from "./reset-mocks";

const initial = () => ({
  ...({
    // サイドバーに出す並び。テストの中から変える
    list: [] as Category[],
    // 端末の保存から読み終えたか。テストの中から変える
    loaded: true as boolean,
  } satisfies Partial<typeof categories>),
  // 本物は外に出さない値。
  // サーバから一度でも受け取ったか。テストの中から変える
  received: true,
  // ほかで消されたカテゴリの数。list から外したことを伝えるテストの中で増やす
  removed: 0,
});

export const fakeCategories = $state({
  ...initial(),
  get ids(): ReadonlySet<string> {
    return new Set(fakeCategories.list.map((category) => category.id));
  },
  get(id: string): Category | undefined {
    return fakeCategories.list.find((category) => category.id === id);
  },
  // このタブで消えたと分かったかは扱わない(src/lib/categories/categories.integration.test.ts で確かめている)
  missing(id: string): boolean {
    return fakeCategories.loaded && fakeCategories.received && !fakeCategories.get(id);
  },
  get missingRevision(): string {
    return `${fakeCategories.loaded} ${fakeCategories.received} ${fakeCategories.removed}`;
  },
  load: vi.fn(async () => {}),
  add: vi.fn(),
  rename: vi.fn(),
  remove: vi.fn(),
} satisfies Partial<typeof categories>);

// 始めの状態(カテゴリなし・読み終えて、受け取った)に戻す。前のテストで変えた値・仕込んだ動きを残さないため
export function resetCategories(): void {
  Object.assign(fakeCategories, initial());
  resetMocks(fakeCategories);
}
