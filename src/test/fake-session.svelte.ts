// ブラウザのテストで、ログインの状態(src/lib/auth/session.svelte.ts)の代わりに使う。
// 本物と同じく、値を変えると画面に伝わる($state)。サーバーとのやり取りはしない(session のテストで確かめている)
import { vi } from "vitest";

export const fakeSession = $state({
  // ログインが要るか。テストの中から変える
  loginRequired: false,
  login: vi.fn(),
});
