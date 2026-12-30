import { expect, it, vi } from "vitest";
import { silenceErrors } from "../test/console";
import { listeners } from "./listeners";

it("登録した先の全てに、登録した順に、渡したものを知らせる", () => {
  const { add, notify } = listeners<[string]>();
  const told: string[] = [];
  add((name) => told.push(`1: ${name}`));
  add((name) => told.push(`2: ${name}`));
  notify("memos");
  expect(told).toEqual(["1: memos", "2: memos"]);
});

it("1つが投げても、残りの先に知らせ、知らせた側には投げず、コンソールに出す", () => {
  const error = silenceErrors();
  const failure = new Error("知らせた先の失敗");
  const { add, notify } = listeners();
  const later = vi.fn();
  add(() => {
    throw failure;
  });
  add(later);
  expect(() => notify()).not.toThrow();
  expect(later).toHaveBeenCalledOnce();
  expect(error).toHaveBeenCalledExactlyOnceWith(failure);
});
