// ブラウザのテストで、サインインの状態(src/lib/auth/session.svelte.ts)の代わりに使う。
// 本物と同じく、値を変えると画面に伝わる($state)。サーバとのやり取りはしない(session のテストで確かめている)
import { vi } from "vitest";
import type { session } from "../lib/auth/session.svelte";
import { resetMocks } from "./reset-mocks";

export const fakeSession = $state({
  // サインインが要るか。テストの中から変える
  signInRequired: false as boolean,
  // サインインが要らなくなったのが、ほかのタブのサインインのためか。signInRequired を下ろす前に、テストの中から変える
  signedInByOtherTab: false as boolean,
  // このタブでサインアウトしている最中か。signOut の代わりから変える
  signingOut: false as boolean,
  // 端末のデータを消し、読み込み直すのを待っているか。signInRequired を立てる前に、テストの中から変える
  finishingSignOut: false as boolean,
  finishIfSignedOut: vi.fn(),
  signIn: vi.fn(),
} satisfies Partial<typeof session>);

// 始めの状態(サインインは要らない)に戻す。前のテストで変えた値・仕込んだ動きを残さないため
export function resetSession(): void {
  fakeSession.signInRequired = false;
  fakeSession.signedInByOtherTab = false;
  fakeSession.signingOut = false;
  fakeSession.finishingSignOut = false;
  resetMocks(fakeSession);
}
