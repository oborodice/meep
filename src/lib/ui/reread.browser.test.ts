import { expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import RereadNotice from "../../test/RereadNotice.svelte";
import { openDialog } from "../../test/open-dialog";
import { regionInPlace } from "../../test/region-in-place";
import { quietPeriod } from "../../test/wait";

const element = () => page.getByTestId("notice").element();

// close の間に、文を入れ直したか
async function rereadBy(close: () => unknown): Promise<boolean> {
  const before = element();
  close();
  await quietPeriod();
  return element() !== before;
}

it("dialog が開いている間に変わった文を、閉じたときに1回だけ入れ直す", async () => {
  const { rerender } = await render(RereadNotice, { text: undefined });
  const dialog = openDialog();
  await rerender({ text: "失敗しました。" });
  expect(await rereadBy(() => dialog.close())).toBe(true);
  dialog.showModal();
  expect(await rereadBy(() => dialog.close())).toBe(false);
});

it("dialog が全て閉じるまでは、入れ直さない", async () => {
  const { rerender } = await render(RereadNotice, { text: undefined });
  const [first, second] = [openDialog(), openDialog()];
  await rerender({ text: "失敗しました。" });
  expect(await rereadBy(() => second.close())).toBe(false);
  expect(await rereadBy(() => first.close())).toBe(true);
});

it("開く前から変わっていなければ、閉じても入れ直さない(2度読まないように)", async () => {
  await render(RereadNotice, { text: "失敗しました。" });
  const dialog = openDialog();
  expect(await rereadBy(() => dialog.close())).toBe(false);
});

it("変わっても、開く前の文に戻っていれば、入れ直さない", async () => {
  const { rerender } = await render(RereadNotice, { text: "失敗しました。" });
  const dialog = openDialog();
  await rerender({ text: undefined });
  await rerender({ text: "失敗しました。" });
  expect(await rereadBy(() => dialog.close())).toBe(false);
});

it("開く前に消えていた文が、開いている間にまた出たら、同じ文でも入れ直す", async () => {
  const { rerender } = await render(RereadNotice, { text: "失敗しました。" });
  await rerender({ text: undefined });
  const dialog = openDialog();
  await rerender({ text: "失敗しました。" });
  expect(await rereadBy(() => dialog.close())).toBe(true);
});

it("閉じたときに読ませた後、次に開いている間に、その前の文に戻ったら、また入れ直す", async () => {
  const { rerender } = await render(RereadNotice, { text: "1枚目の失敗。" });
  const dialog = openDialog();
  await rerender({ text: "2枚目の失敗。" });
  expect(await rereadBy(() => dialog.close())).toBe(true);
  dialog.showModal();
  await rerender({ text: "1枚目の失敗。" });
  expect(await rereadBy(() => dialog.close())).toBe(true);
});

it("閉じるのと同時に、文に関わらない状態だけが変わっても、入れ直す", async () => {
  const { component, rerender } = await render(RereadNotice, { text: undefined });
  const dialog = openDialog();
  await rerender({ text: "失敗しました。" });
  const reread = await rereadBy(() => {
    component.touch();
    dialog.close();
  });
  expect(reread).toBe(true);
});

it("dialog が開いていても読まれる文(readAnyway)は、入れ直さない", async () => {
  const { rerender } = await render(RereadNotice, { text: undefined, readAnyway: true });
  const dialog = openDialog();
  await rerender({ text: "失敗しました。" });
  expect(await rereadBy(() => dialog.close())).toBe(false);
});

it("囲みを置いた所が止まっている間に変わった文は、また使えるようになったときに1回だけ入れ直す", async () => {
  const { place, region } = regionInPlace();
  const { rerender } = await render(RereadNotice, { text: undefined, region });
  place.inert = true;
  await rerender({ text: "失敗しました。" });
  expect(await rereadBy(() => (place.inert = false))).toBe(true);
  place.inert = true;
  expect(await rereadBy(() => (place.inert = false))).toBe(false);
});

it("dialog が閉じると同時に、囲みを置いた所が止まったら、また使えるようになるまで入れ直さない(サインイン画面に切り替わった)", async () => {
  const { place, region } = regionInPlace();
  const { rerender } = await render(RereadNotice, { text: undefined, region });
  const dialog = openDialog();
  await rerender({ text: "失敗しました。" });
  const stopped = await rereadBy(() => {
    dialog.close();
    place.inert = true;
  });
  expect(stopped).toBe(false);
  expect(await rereadBy(() => (place.inert = false))).toBe(true);
});
