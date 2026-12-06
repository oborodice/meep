// ブラウザのテストで、今の画面(src/lib/nav/route.svelte.ts)の代わりに使う。
// 本物は URL を読み書きし、テストを動かしている画面の URL まで変えてしまうため、置き換える。
// 本物と同じく、値を変えると画面に伝わる($state)。URL と履歴の扱いは、route のテストで確かめている
import { vi } from "vitest";
import { ALL, isSame, pathOf, type Route } from "../lib/nav/routes";

export const fakeRoute = $state({
  // 今の画面。テストの中から変える
  current: ALL as Route,
  path: (to: Route) => pathOf(to),
  is(to: Route): boolean {
    return isSame(fakeRoute.current, to);
  },
  go: vi.fn(),
  replace: vi.fn(),
});

export function resetRoute(): void {
  fakeRoute.current = ALL;
  fakeRoute.go.mockClear();
  fakeRoute.replace.mockClear();
}
