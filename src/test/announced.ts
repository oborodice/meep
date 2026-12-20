import { expect } from "vitest";
import { page } from "vitest/browser";

// 押したボタンが消える操作の読み上げ(Announcer.svelte)。知らせは同じ文でも入れ直して読ませるため、
// action の後に、前とは別の要素として入ったかで見る(前のテストの知らせが残っていても、した操作で入れ直したと分かるように)
export async function expectAnnounced(text: string, action: () => Promise<unknown>) {
  const announced = page.getByRole("status").getByText(text, { exact: true });
  const before = announced.query();
  await action();
  await expect
    .poll(() => {
      const now = announced.query();
      return now !== null && now !== before;
    })
    .toBe(true);
}
