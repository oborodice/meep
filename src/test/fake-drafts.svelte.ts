// ブラウザのテストで、書きかけの置き場所(src/lib/memos/drafts.svelte.ts)の代わりに使う。いつも空の書きかけから始め、
// 端末には残さない(画面を移る・読み込み直すと戻ることは、src/lib/memos/drafts.integration.test.ts と App.drafts のテストで確かめている)
import { vi } from "vitest";
import { Draft } from "../lib/memos/draft.svelte";
import type { drafts } from "../lib/memos/drafts.svelte";
import { resetMocks } from "./reset-mocks";

export const fakeDrafts = {
  open: vi.fn((categoryId: string | null) => new Draft(categoryId)),
  claim: vi.fn<typeof drafts.claim>(async () => undefined),
  claimed: vi.fn(async (): Promise<unknown> => undefined),
  added: vi.fn((draft: Draft) => draft.renew()),
  close: vi.fn<typeof drafts.close>((draft, tell) => draft.attachments.leaveScreen(tell)),
} satisfies typeof drafts;

export function resetDrafts(): void {
  resetMocks(fakeDrafts);
}
