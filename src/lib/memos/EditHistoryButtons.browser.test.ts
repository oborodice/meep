import { expect, it, onTestFinished } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { EditHistory } from "./edit-history.svelte";
import EditHistoryButtons, { announceStep } from "./EditHistoryButtons.svelte";
import Announcer from "../ui/Announcer.svelte";
import { expectAnnounced } from "../../test/announced";
import { focusedOutsideInput } from "../../test/outside-input";

const undoButton = page.getByRole("button", { name: "取り消し" });
const redoButton = page.getByRole("button", { name: "やり直し" });

// 履歴を付けた入力欄を、部品の外に置いて選ぶ
async function withTextarea() {
  const textarea = focusedOutsideInput("textarea");
  const history = new EditHistory(announceStep);
  onTestFinished(history.attach(textarea));
  await render(EditHistoryButtons, { history });
  return textarea;
}

it("押すと、取り消し・やり直しをする", async () => {
  const textarea = await withTextarea();
  await userEvent.keyboard("abc");
  await undoButton.click();
  expect(textarea.value).toBe("");
  await redoButton.click();
  expect(textarea.value).toBe("abc");
});

it("取り消した・やり直したことを、読み上げに伝える", async () => {
  await render(Announcer);
  await withTextarea();
  await userEvent.keyboard("abc");
  await expectAnnounced("取り消しました。", () => undoButton.click());
  await expectAnnounced("やり直しました。", () => redoButton.click());
});

it("できないときは、押せないと伝える(押せるかは、打つ・取り消すで変わる)", async () => {
  await withTextarea();
  await expect.element(undoButton).toHaveAttribute("aria-disabled", "true");
  await expect.element(redoButton).toHaveAttribute("aria-disabled", "true");
  await userEvent.keyboard("a");
  await expect.element(undoButton).toHaveAttribute("aria-disabled", "false");
  await undoButton.click();
  await expect.element(undoButton).toHaveAttribute("aria-disabled", "true");
  await expect.element(redoButton).toHaveAttribute("aria-disabled", "false");
});

// 押せないときも押しを受けることは、IconButton のテストで確かめている
it("押しても、入力欄から選択を移さない(カードでは、離れるとボタンごと隠れるため)", async () => {
  const textarea = await withTextarea();
  await userEvent.keyboard("a");
  await undoButton.click();
  expect(document.activeElement).toBe(textarea);
});
