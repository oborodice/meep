import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { OutdatedError, UnauthorizedError } from "#shared/api";
import { getUnsaved, takeUpUnsaved } from "#shared/db";
import { sendAll } from "#shared/send";
import { JUST_TYPED_MS } from "#shared/take-up-just-typed";
import { silenceErrors } from "#shared/test/console";
import { at } from "#shared/test/time";
import { sendLeft } from "./send-left";

// 端末の保存と、送る処理は、読み込むだけで IndexedDB を開くため置き換える(重ね方・送り方は、それぞれの結合テストで確かめている)
vi.mock("#shared/db", () => ({ getUnsaved: vi.fn(), takeUpUnsaved: vi.fn() }));
vi.mock("#shared/send", () => ({ sendAll: vi.fn() }));

// 起きたことを、起きた順に
let steps: string[];
// 重ねると行が変わるもの
let changed: { memos: string[]; categories: string[] };

beforeEach(() => {
  steps = [];
  changed = { memos: [], categories: [] };
  vi.mocked(getUnsaved).mockResolvedValue([]);
  vi.mocked(takeUpUnsaved).mockImplementation(async (store) => {
    await new Promise((resolve) => setTimeout(resolve));
    steps.push(`重ねた ${store}`);
    return changed[store];
  });
  vi.mocked(sendAll).mockImplementation(async () => void steps.push("送った"));
  vi.stubGlobal(
    "BroadcastChannel",
    class {
      readonly name: string;
      #closed = false;
      constructor(name: string) {
        this.name = name;
      }
      postMessage(data: unknown) {
        // 本物と同じく、閉じた後は投げる
        if (this.#closed) throw new Error("The channel is closed");
        steps.push(`知らせた ${this.name} ${JSON.stringify(data)}`);
      }
      close() {
        this.#closed = true;
        steps.push(`閉じた ${this.name}`);
      }
    },
  );
});

afterEach(() => {
  for (const mock of [getUnsaved, takeUpUnsaved, sendAll]) vi.mocked(mock).mockReset();
});

it("残った文字を、メモにもカテゴリにも重ね終えてから、送信待ちを送る", async () => {
  await sendLeft();
  expect(steps).toEqual(["重ねた memos", "重ねた categories", "送った"]);
});

it("重ねるのは、画面を開いたときと同じく、打ったばかりのものだけ(古いものは、ほかの端末で直しているかもしれないため)", async () => {
  vi.stubGlobal("navigator", { onLine: true });
  at(1_000_000);
  await sendLeft();
  const typedAfter = 1_000_000 - JUST_TYPED_MS;
  for (const store of ["memos", "categories"])
    expect(takeUpUnsaved).toHaveBeenCalledWith(store, expect.objectContaining({ typedAfter }));
});

it("端末から読めなければ、記録して、送らずにやめる", async () => {
  const error = silenceErrors();
  const failure = new Error("unreadable");
  vi.mocked(getUnsaved).mockRejectedValue(failure);
  await expect(sendLeft()).resolves.toBeUndefined();
  expect(error).toHaveBeenCalledWith(failure);
  expect(sendAll).not.toHaveBeenCalled();
});

it("行が変わったら、開いている画面に知らせる", async () => {
  changed = { memos: ["a"], categories: ["c"] };
  await sendLeft();
  expect(steps).toContain('知らせた meep-memos {"saved":["a"],"deleted":[]}');
  expect(steps).toContain('知らせた meep-categories {"saved":["c"],"deleted":[]}');
  expect(steps).toEqual(expect.arrayContaining(["閉じた meep-memos", "閉じた meep-categories"]));
});

it("空にして離れたメモだけは、重ねずに残す(消すのは、サーバの変更を受け取った画面のため)", async () => {
  vi.mocked(getUnsaved).mockResolvedValue([
    { store: "memos", id: "emptied", text: "", updatedAt: 1, leftEmpty: true },
    { store: "memos", id: "typed", text: "打った文字", updatedAt: 1 },
    // 画像の付いたメモの、本文だけを空にした
    { store: "memos", id: "onlyImages", text: "", updatedAt: 1 },
  ]);
  await sendLeft();
  expect(takeUpUnsaved).toHaveBeenCalledWith(
    "memos",
    expect.objectContaining({ except: new Set(["emptied"]) }),
  );
});

it.each([
  ["サインインが要る(401)", new UnauthorizedError()],
  ["画面が古い(409)", new OutdatedError()],
])("%sなら、何も記録しない(次に開いた画面が促す)", async (_, failure) => {
  const error = silenceErrors();
  vi.mocked(sendAll).mockRejectedValue(failure);
  await expect(sendLeft()).resolves.toBeUndefined();
  expect(error).not.toHaveBeenCalled();
});

it("ほかの失敗は、記録して、投げない", async () => {
  const error = silenceErrors();
  const failure = new Error("offline");
  vi.mocked(sendAll).mockRejectedValue(failure);
  await expect(sendLeft()).resolves.toBeUndefined();
  expect(error).toHaveBeenCalledWith(failure);
});
