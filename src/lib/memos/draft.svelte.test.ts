import { expect, it, vi } from "vitest";
import { UUID } from "#shared/test/uuid";
import { imageFile, nameOf, resized } from "../../test/images";
import { resizeImage, type ResizedImage } from "../images/resize";
import { Draft } from "./draft.svelte";

// 縮める処理は、ブラウザでしか動かないため、終わるときをテストが決める
vi.mock("../images/resize", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../images/resize")>()),
  resizeImage: vi.fn(),
}));

it("本文も画像もなければ空で、捨ててよい。空白だけの本文も空とみなす", () => {
  const draft = new Draft(null);
  expect([draft.empty, draft.blank]).toEqual([true, true]);
  draft.body = " \n";
  expect([draft.empty, draft.blank]).toEqual([true, true]);
  draft.body = "本文";
  expect([draft.empty, draft.blank]).toEqual([false, false]);
});

it("画像を縮めている途中は、端末に残すものはまだないが、捨ててはいけない", async () => {
  const resizing = Promise.withResolvers<ResizedImage>();
  vi.mocked(resizeImage).mockReturnValueOnce(resizing.promise);
  const draft = new Draft(null);
  const added = draft.attachments.add([imageFile("a")]);
  expect([draft.empty, draft.blank]).toEqual([true, false]);
  resizing.resolve(resized("a"));
  await added;
  expect([draft.empty, draft.blank]).toEqual([false, false]);
});

it("端末に残しておいた書きかけの、ID・本文・時刻・画像を続ける", async () => {
  const draft = new Draft("c1");
  draft.restore({ id: "d", body: "書きかけ", updatedAt: 5 }, [{ id: "i", ...resized("a") }]);
  expect(draft).toMatchObject({ id: "d", body: "書きかけ", updatedAt: 5, categoryId: "c1" });
  expect(await Promise.all(draft.attachments.images.map(nameOf))).toEqual(["a"]);
});

it("追加した後は、空にして、別の ID の書きかけにする", () => {
  const draft = new Draft(null);
  draft.restore({ id: "d", body: "書きかけ", updatedAt: 5 }, [{ id: "i", ...resized("a") }]);
  draft.renew();
  expect(draft.blank).toBe(true);
  expect(draft.id).not.toBe("d");
});

it("ID は、初めも、追加した後も UUID(追加すると、メモの ID になるため)", () => {
  const draft = new Draft(null);
  expect(draft.id).toMatch(UUID);
  draft.renew();
  expect(draft.id).toMatch(UUID);
});
