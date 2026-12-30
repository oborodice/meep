import { expect, it } from "vitest";
import { dialogOpen } from "./open-dialogs";
import { openDialog } from "../../test/open-dialog";

it("dialog が開いている間だけ、開いていると答える", () => {
  expect(dialogOpen()).toBe(false);
  const dialog = openDialog();
  expect(dialogOpen()).toBe(true);
  dialog.close();
  expect(dialogOpen()).toBe(false);
});
