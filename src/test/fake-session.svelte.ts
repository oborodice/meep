// ブラウザのテストで、サインインの状態(src/lib/auth/session.svelte.ts)の代わりに使う。
// 本物と同じく、値を変えると画面に伝わる($state)。サーバとのやり取りはしない(session のテストで確かめている)
import { vi } from "vitest";
import { resetMocks } from "./reset-mocks";

export const fakeSession = $state({
  // サインインが要るか。テストの中から変える
  signInRequired: false,
  signIn: vi.fn(),
});

// 始めの状態(サインインは要らない)に戻す。前のテストで変えた値・仕込んだ動きを残さないため
export function resetSession(): void {
  fakeSession.signInRequired = false;
  resetMocks(fakeSession);
}
