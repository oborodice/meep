// ブラウザのテストで、サインインの状態(src/lib/auth/session.svelte.ts)の代わりに使う。
// 本物と同じく、値を変えると画面に伝わる($state)。サーバーとのやり取りはしない(session のテストで確かめている)
import { vi } from "vitest";

export const fakeSession = $state({
  // サインインが要るか。テストの中から変える
  signInRequired: false,
  signIn: vi.fn(),
});
