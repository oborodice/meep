import { expect, it, onTestFinished } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { EditHistory } from "./edit-history.svelte";
import EditHistoryButtons from "./EditHistoryButtons.svelte";

const undoButton = page.getByRole("button", { name: "取り消し" });
const redoButton = page.getByRole("button", { name: "やり直し" });

// 履歴を付けた入力欄を、部品の外に置いて選ぶ。途中で落ちても残らないよう、テストの終わりに外す
async function withTextarea() {
  const textarea = document.body.appendChild(document.createElement("textarea"));
  const history = new EditHistory();
  const detach = history.attach(textarea);
  await render(EditHistoryButtons, { history });
  textarea.focus();
  onTestFinished(() => {
    detach();
    textarea.remove();
  });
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

it("マウスを重ねたときにも、名前を出す(絵だけでは何をするか分かりにくいため)", async () => {
  await withTextarea();
  await expect.element(undoButton).toHaveAttribute("title", "取り消し");
  await expect.element(redoButton).toHaveAttribute("title", "やり直し");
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

it("押しても(押せないときも)、入力欄から選択を移さない(カードでは、離れるとボタンごと隠れるため)", async () => {
  const textarea = await withTextarea();
  await undoButton.click({ force: true });
  expect(document.activeElement).toBe(textarea);
  await userEvent.keyboard("a");
  await undoButton.click();
  expect(document.activeElement).toBe(textarea);
});
