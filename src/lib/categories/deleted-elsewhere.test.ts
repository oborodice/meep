import { beforeEach, expect, it, vi } from "vitest";
import type { Attachments } from "../images/attach/attachments.svelte";
import { leaveDeletedCategory, takeDraft, takeMoved, type Draft } from "./deleted-elsewhere";

function draft(body: string): Draft {
  return { body, attachments: { dispose: vi.fn() } as unknown as Attachments, focused: false };
}

beforeEach(() => {
  takeDraft();
  takeMoved();
});

it("渡した書きかけは、1度だけ受け取れる", () => {
  const left = draft("書きかけ");
  leaveDeletedCategory(left);
  expect(takeDraft()).toBe(left);
  expect(takeDraft()).toBeUndefined();
});

it("移ったことは、書きかけが空でも伝わり、1度だけ読む", () => {
  expect(takeMoved()).toBe(false);
  leaveDeletedCategory();
  expect(takeDraft()).toBeUndefined();
  expect(takeMoved()).toBe(true);
  expect(takeMoved()).toBe(false);
});

it("受け取られないまま次が来たら、前の書きかけの画像を片付け、次の書きかけを渡す", () => {
  const first = draft("前");
  const second = draft("次");
  leaveDeletedCategory(first);
  leaveDeletedCategory(second);
  expect(first.attachments.dispose).toHaveBeenCalledOnce();
  expect(second.attachments.dispose).not.toHaveBeenCalled();
  expect(takeDraft()).toBe(second);
});
