// ブラウザのテストの偽物(fake-*.svelte.ts)を片付けるときに使う
import { vi } from "vitest";

// target が持つ関数(vi.fn)ごとに、呼ばれた記録と仕込んだ動き(使われずに残った mockImplementationOnce も)を消し、
// 作ったときの動きに戻す(mockReset)。前のテストで仕込んだ動きが、後のテストに持ち越されないため
export function resetMocks(target: object): void {
  for (const value of Object.values(target)) if (vi.isMockFunction(value)) value.mockReset();
}
