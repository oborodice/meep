import { beforeEach, expect, it } from "vitest";
import { leaveDeletedCategory, takeFormFocus, takeMoved } from "./deleted-elsewhere";

beforeEach(() => {
  takeFormFocus();
  takeMoved();
});

it("渡した、選んでいた所は、1度だけ受け取れる", () => {
  leaveDeletedCategory("button");
  expect(takeFormFocus()).toBe("button");
  expect(takeFormFocus()).toBeUndefined();
});

it("移ったことは、書いている途中でなくても伝わり、1度だけ読む", () => {
  expect(takeMoved()).toBe(false);
  leaveDeletedCategory();
  expect(takeFormFocus()).toBeUndefined();
  expect(takeMoved()).toBe(true);
  expect(takeMoved()).toBe(false);
});

it("受け取られないまま、書いている途中でない次が来たら、前の所は渡さない", () => {
  leaveDeletedCategory("button");
  leaveDeletedCategory();
  expect(takeFormFocus()).toBeUndefined();
});
