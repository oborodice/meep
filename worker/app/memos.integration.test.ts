import { beforeAll, describe, expect, it } from "vitest";
import { MEMO_FIELDS, type MemoPatchResponse } from "#shared/api";
import { MAX_IMAGES, type MemoImage } from "#shared/image";
import { MAX_BODY_LENGTH } from "#shared/memo";
import { MERGES } from "#shared/test/merge-images";
import { MAX_CHANGED_IMAGES, MAX_MERGED_IMAGES } from "./memos";
import { signIn, newId, onOtherDevice } from "../test/api";
import { upload } from "../test/images";
import { put as putCategory, remove as removeCategory } from "../test/categories";
import { callMemosApi, find, memosSeq, pull, save, patchRaw, remove } from "../test/memos";
import { expectInvalid } from "../test/responses";

beforeAll(signIn);

// 正しいメモの項目
const fields = {
  body: "本文",
  createdAt: 1,
  updatedAt: 1,
  trashedAt: null,
  categoryId: null,
  images: [],
};

// patchRaw で送る、正しい中身(受け付ける値を確かめるときは、ここから1か所だけ変える)
const memo = { ...fields, changed: [...MEMO_FIELDS] };

// メモに付ける画像の1枚(ID は毎回新しく作る)。変えたい項目は fields で上書きする(確かめるため、正しくない値も入れられる)
function image(fields: Record<string, unknown> = {}): MemoImage {
  return { id: newId(), width: 1600, height: 1200, type: "image/webp", ...fields } as MemoImage;
}

describe("追加と編集(PATCH)", () => {
  it("編集すると、本文と更新時刻を上書きし、作成時刻は最初のまま", async () => {
    const id = newId();
    await save(id, "最初", { createdAt: 100 });
    await save(id, "編集", { createdAt: 999, updatedAt: 200 });

    const memo = await find(id);
    expect(memo).toMatchObject({ body: "編集", createdAt: 100, updatedAt: 200 });
  });

  // オフラインで書いて、送る前にゴミ箱に入れると、送信待ちは1件にまとまり、初めからゴミ箱に入って届く
  it("初めて届いたメモがゴミ箱に入っていても、そのまま保存する", async () => {
    const id = newId();
    const since = await memosSeq();
    await save(id, "本文", { trashedAt: 300 });
    expect((await pull(since)).memos).toMatchObject([{ id, trashedAt: 300 }]);
  });

  it("入っているカテゴリも上書きし、未分類にも戻せる", async () => {
    const id = newId();
    const categoryId = newId();
    await save(id, "本文", { categoryId });
    expect(await find(id)).toMatchObject({ categoryId });
    await save(id, "本文", { categoryId: null });
    expect(await find(id)).toMatchObject({ categoryId: null });
  });

  it("付けた画像を、付けた順のまま返し、上書きで付け替え・空にもできる", async () => {
    const id = newId();
    const images = [image(), image({ width: 1, height: 1 }), image()];
    await save(id, "本文", { images });
    expect((await find(id))?.images).toEqual(images);

    const replaced = [images[2]!];
    await save(id, "本文", { images: replaced });
    expect((await find(id))?.images).toEqual(replaced);
    await save(id, "本文", { images: [] });
    expect((await find(id))?.images).toEqual([]);
  });

  it("画像の知らない項目は残さない", async () => {
    const id = newId();
    const known = image();
    expect(
      (await patchRaw(id, { ...memo, images: [{ ...known, url: "https://example.com/x" }] }))
        .status,
    ).toBe(200);
    expect((await find(id))?.images).toEqual([known]);
  });

  it("ゴミ箱に入れる・戻すも上書きで、差分で伝わる", async () => {
    const id = newId();
    await save(id, "本文");
    const since = await memosSeq();
    await save(id, "本文", { updatedAt: 2, trashedAt: 300 });
    expect((await pull(since)).memos).toMatchObject([{ id, trashedAt: 300 }]);

    const trashed = await memosSeq();
    await save(id, "本文", { updatedAt: 3 });
    expect((await pull(trashed)).memos).toMatchObject([{ id, trashedAt: null }]);
  });

  it("編集も差分で伝わる", async () => {
    const id = newId();
    await save(id, "最初");
    const since = await memosSeq();
    await save(id, "編集");

    const { memos } = await pull(since);
    expect(memos).toMatchObject([{ id, body: "編集" }]);
  });

  it("同じ内容を何度送っても、1件のまま(送り直しで重複しない)", async () => {
    const id = newId();
    await save(id, "同じ");
    await save(id, "同じ");

    const { memos } = await pull();
    expect(memos.filter((m) => m.id === id)).toHaveLength(1);
  });

  // 決めた動き。本文が変わったかは確かめず、送り直しでも番号を進める(ほかの端末が同じ内容をもう一度受け取るだけで害はない)
  it("同じ内容を送り直しても番号は進み、差分にもう一度出る", async () => {
    const id = newId();
    await save(id, "同じ");
    const since = await memosSeq();
    await save(id, "同じ");

    const { memos, seq } = await pull(since);
    expect(memos.map((m) => m.id)).toEqual([id]);
    expect(seq).toBeGreaterThan(since);
  });

  // ゴミ箱に入れる等、本文を触らない操作で、古い本文を送った端末が、ほかの端末で直した本文を消さないように
  it("すでにあるメモは、変えた項目だけを書き換え、ほかの項目は送った値でも変えない", async () => {
    const id = newId();
    const categoryId = newId();
    const images = [image()];
    await save(id, "直した本文", { updatedAt: 2, categoryId, images });
    await save(id, "古い本文", { updatedAt: 1, trashedAt: 300, changed: ["trashedAt"] });

    expect(await find(id)).toMatchObject({
      body: "直した本文",
      updatedAt: 2,
      trashedAt: 300,
      categoryId,
      images,
    });
  });

  it.each(MEMO_FIELDS.filter((field) => field !== "createdAt"))(
    "%s も、変えたとあれば書き換える",
    async (field) => {
      const id = newId();
      const next = {
        body: "新しい本文",
        updatedAt: 2,
        trashedAt: 300,
        categoryId: newId(),
        images: [image()],
      }[field];
      await save(id, "本文");
      expect((await patchRaw(id, { ...memo, [field]: next, changed: [field] })).status).toBe(200);
      expect((await find(id))?.[field]).toEqual(next);
    },
  );

  // 決めた動き。端末で同じ内容のまま保存し直すと、変えた項目のない送信待ちが届く。番号が進むのは、送り直しと同じく害がない
  it("変えた項目がなければ、どの項目も書き換えず、番号だけ進む", async () => {
    const id = newId();
    await save(id, "本文");
    const since = await memosSeq();
    await save(id, "届いた別の本文", { trashedAt: 300, changed: [] });

    expect((await pull(since)).memos).toMatchObject([{ id, body: "本文", trashedAt: null }]);
  });

  // オフラインで書いたメモは、まだサーバにない。届いたときに、変えた項目だけで作ると、ほかの項目が抜けるため
  it("まだないメモは、変えた項目によらず、全部の項目で作る", async () => {
    const id = newId();
    const categoryId = newId();
    await save(id, "本文", {
      createdAt: 10,
      updatedAt: 20,
      trashedAt: 30,
      categoryId,
      changed: [],
    });
    expect(await find(id)).toMatchObject({
      body: "本文",
      createdAt: 10,
      updatedAt: 20,
      trashedAt: 30,
      categoryId,
    });
  });

  it("端末の時刻(updatedAt)が古くても、サーバに後から届いた方を採用する", async () => {
    const id = newId();
    await save(id, "新しい編集", { updatedAt: 2000 });
    await save(id, "古い編集", { updatedAt: 1000 });

    const memo = await find(id);
    expect(memo).toMatchObject({ body: "古い編集", updatedAt: 1000 });
  });
});

describe("応答が届かず、ほかの端末が変えた後に、同じ変更を送り直したとき", () => {
  const values = {
    body: ["最初", "送った", "ほかの端末"],
    updatedAt: [1, 2, 3],
    trashedAt: [null, 300, 400],
    categoryId: [null, newId(), newId()],
    images: [[], [image()], [image(), image()]],
  } as const;
  const editable = MEMO_FIELDS.filter((field) => field !== "createdAt");

  it.each(editable)("作ったメモの %s を、ほかの端末が変えた値から戻さない", async (field) => {
    const id = newId();
    const [, sent, other] = values[field];
    const creation = { ...memo, [field]: sent, changeToken: newId() };
    await patchRaw(id, creation);
    await onOtherDevice(async () => {
      await patchRaw(id, { ...memo, [field]: other, changed: [field] });
    });

    expect((await patchRaw(id, creation)).status).toBe(200);
    expect((await find(id))?.[field]).toEqual(other);
  });

  it.each(editable)("直した %s を、ほかの端末が変えた値から戻さない", async (field) => {
    const id = newId();
    const [first, sent, other] = values[field];
    await patchRaw(id, { ...memo, [field]: first });
    const edit = { ...memo, [field]: sent, changed: [field], changeToken: newId() };
    await patchRaw(id, edit);
    await onOtherDevice(async () => {
      await patchRaw(id, { ...memo, [field]: other, changed: [field] });
    });

    expect((await patchRaw(id, edit)).status).toBe(200);
    expect((await find(id))?.[field]).toEqual(other);
  });
});

// 本文と違い、並べて置けるため、後から届いた方だけを残さない
describe("2つの端末で変えた画像", () => {
  // 画像のメモを作り、ID を返す
  async function memoWith(images: MemoImage[]): Promise<string> {
    const id = newId();
    await save(id, "本文", { images });
    return id;
  }
  // 付けた・外した画像(ids)を添えて、端末の今の一覧(images)を送る
  const change = (id: string, images: MemoImage[], ids: MemoImage[], fields = {}) =>
    patchRaw(id, {
      ...memo,
      images,
      changed: ["images", "updatedAt"],
      imageIds: ids.map((image) => image.id),
      ...fields,
    });

  it.each(MERGES)("$name", async ({ held, latest, ids, merged }) => {
    const named = new Map(Array.from("abxyz", (name) => [name, image()]));
    const images = (names: string) => Array.from(names, (name) => named.get(name)!);
    const id = await memoWith(images(held));
    expect((await change(id, images(latest), images(ids))).status).toBe(200);
    expect((await find(id))?.images).toEqual(images(merged));
  });

  it("片方が本文だけを直しても、もう片方が付けた・外した画像はそのまま", async () => {
    const [a, x] = [image(), image()];
    const id = await memoWith([a]);
    await change(id, [x], [a, x]);
    await save(id, "直した", { images: [a], changed: ["body"] });
    expect(await find(id)).toMatchObject({ body: "直した", images: [x] });
  });

  it("応答が届かず、ほかの端末が付けて外した後に送り直しても、結果は変わらない", async () => {
    const [x, y] = [image(), image()];
    const id = await memoWith([]);
    const lost = { changeToken: newId() };
    await change(id, [x], [x], lost);
    await onOtherDevice(async () => void (await change(id, [y], [x, y])));
    await change(id, [x], [x], lost);
    expect((await find(id))?.images).toEqual([y]);
  });

  // 端末が待つのをやめた、作る変更。その後の変更の印で上書きされていて、送り直しとは見分けられない
  it("作る変更が、後の変更より遅れてもう一度届いても、ほかの端末が付けた画像を残す", async () => {
    const [x, y] = [image(), image()];
    const id = newId();
    const creation = { changed: [...MEMO_FIELDS], changeToken: newId() };
    await change(id, [x], [x], creation);
    await save(id, "直した", { images: [x], changed: ["body"] });
    await onOtherDevice(async () => void (await change(id, [x, y], [y])));
    await change(id, [x], [x], creation);
    expect((await find(id))?.images).toEqual([x, y]);
  });

  it("どちらも上限までなら、合わせて上限を超えても全部残し、その後の本文の変更も受け付ける", async () => {
    const full = () => Array.from({ length: MAX_IMAGES }, () => image());
    const [phone, laptop] = [full(), full()];
    const id = await memoWith([]);
    await change(id, phone, phone);
    await change(id, laptop, laptop);
    const all = [...phone, ...laptop];
    await save(id, "直した", { images: all, changed: ["body"] });
    expect(await find(id)).toMatchObject({ body: "直した", images: all });
  });

  it("もう片方がゴミ箱に入れていたら、ゴミ箱の中のメモに付く", async () => {
    const x = image();
    const id = await memoWith([]);
    await save(id, "本文", { trashedAt: 300, changed: ["trashedAt"] });
    await change(id, [x], [x]);
    expect(await find(id)).toMatchObject({ trashedAt: 300, images: [x] });
  });

  it("もう片方が完全に削除していたら、消えたまま(削除を優先する)", async () => {
    const x = image();
    const id = await memoWith([]);
    await remove(id);
    await change(id, [x], [x]);
    expect(await find(id)).toMatchObject({ deletedAt: expect.any(Number), images: [] });
  });

  // 前の版の端末が、送信待ちに残した変更。どれを付けた・外したかは、もう分からない
  it("付けた・外した画像が分からない変更では、一覧を丸ごと書き換える", async () => {
    const [a, x, y] = [image(), image(), image()];
    const id = await memoWith([a, x]);
    await save(id, "本文", { images: [x, y], changed: ["images"] });
    expect((await find(id))?.images).toEqual([x, y]);
  });
});

describe("消えたカテゴリに入れるメモ(カテゴリの削除を受け取る前の端末から)", () => {
  async function deletedCategory(): Promise<string> {
    const id = newId();
    await putCategory(id, "消えた");
    await removeCategory(id);
    return id;
  }

  it("作るメモは、ゴミ箱に入れる(時刻はサーバの時計)", async () => {
    const categoryId = await deletedCategory();
    const id = newId();
    const before = Date.now();
    await save(id, "本文", { categoryId });
    const after = Date.now();

    const trashedAt = (await find(id))?.trashedAt;
    expect(trashedAt).toBeGreaterThanOrEqual(before);
    expect(trashedAt).toBeLessThanOrEqual(after);
  });

  it("移すメモも、ゴミ箱に入れる", async () => {
    const categoryId = await deletedCategory();
    const id = newId();
    await save(id, "本文");
    await save(id, "本文", { categoryId, changed: ["categoryId"] });
    expect((await find(id))?.trashedAt).toEqual(expect.any(Number));
  });

  it("もうゴミ箱にあれば、その時刻のまま", async () => {
    const categoryId = await deletedCategory();
    const [created, moved] = [newId(), newId()];
    await save(created, "本文", { categoryId, trashedAt: 300 });
    await save(moved, "本文", { trashedAt: 300 });
    await save(moved, "本文", { categoryId, changed: ["categoryId"] });
    expect(await find(created)).toMatchObject({ trashedAt: 300 });
    expect(await find(moved)).toMatchObject({ trashedAt: 300 });
  });

  it("カテゴリを変えない書き込みでは入れない(ゴミ箱から戻せる)", async () => {
    const categoryId = await deletedCategory();
    const id = newId();
    await save(id, "本文", { categoryId });
    await save(id, "直した本文", { categoryId, trashedAt: null, changed: ["body", "trashedAt"] });
    expect(await find(id)).toMatchObject({ body: "直した本文", trashedAt: null });
  });

  it("今あるカテゴリ・サーバにまだないカテゴリなら入れない", async () => {
    const live = newId();
    await putCategory(live, "ある");
    const [inLive, inUnknown] = [newId(), newId()];
    await save(inLive, "本文", { categoryId: live });
    await save(inUnknown, "本文", { categoryId: newId() });
    expect(await find(inLive)).toMatchObject({ trashedAt: null });
    expect(await find(inUnknown)).toMatchObject({ trashedAt: null });
  });
});

describe("置かれていない画像", () => {
  async function missing(id: string, fields: Record<string, unknown>): Promise<string[]> {
    const res = await patchRaw(id, { ...memo, ...fields });
    expect(res.status).toBe(200);
    return (await res.json<MemoPatchResponse>()).missingImages;
  }

  it("付いている画像のうち、置かれていないものを、付いた順に返す(大きい画像かサムネイルの片方だけでも、ないとする)", async () => {
    const [kept, absent, largeOnly, thumbOnly] = [image(), image(), image(), image()];
    await upload(kept.id);
    await upload(largeOnly.id, ["large"]);
    await upload(thumbOnly.id, ["thumb"]);

    const images = [absent, kept, largeOnly, thumbOnly];
    expect(await missing(newId(), { images })).toEqual([absent.id, largeOnly.id, thumbOnly.id]);
  });

  it("全部置かれていれば空", async () => {
    const kept = image();
    await upload(kept.id);
    expect(await missing(newId(), { images: [kept] })).toEqual([]);
  });

  // 本文を直すたびに R2 を読まないように。画像の一覧を変えていなければ、前に送ったときに確かめている
  it("画像の一覧を変えていなければ、確かめない", async () => {
    const id = newId();
    const absent = image();
    await missing(id, { images: [absent] });
    expect(await missing(id, { body: "直した", images: [absent], changed: ["body"] })).toEqual([]);
  });

  // 前の応答が失われ、端末は、置かれていない画像をまだ知らない
  it("もう書いた変更の送り直しでも、確かめる", async () => {
    const id = newId();
    const absent = image();
    const change = { images: [absent], changeToken: newId() };
    await missing(id, change);
    expect(await missing(id, change)).toEqual([absent.id]);
  });

  // 外された画像を、端末が送り直さないように
  it("送られてきた一覧にあっても、もう外されていた画像は返さない", async () => {
    const id = newId();
    const [gone, added] = [image(), image()];
    await save(id, "本文");
    expect(
      await missing(id, { images: [gone, added], changed: ["images"], imageIds: [added.id] }),
    ).toEqual([added.id]);
  });

  // 端末が、もうないメモのために画像を送り直さないように
  it("削除済みのメモでは、確かめない", async () => {
    const id = newId();
    await save(id, "消す");
    await remove(id);
    expect(await missing(id, { images: [image()], changed: ["images"] })).toEqual([]);
  });
});

describe("削除(DELETE)", () => {
  it("削除の印が付き、差分で伝わる", async () => {
    const id = newId();
    await save(id, "消す");
    const since = await memosSeq();
    await remove(id);

    const { memos } = await pull(since);
    expect(memos).toMatchObject([{ id }]);
    expect(memos[0].deletedAt).toEqual(expect.any(Number));
  });

  it("削除の時刻は、サーバの時計で付ける", async () => {
    const id = newId();
    await save(id, "消す");
    const before = Date.now();
    await remove(id);
    const after = Date.now();

    const memo = await find(id);
    expect(memo?.deletedAt).toBeGreaterThanOrEqual(before);
    expect(memo?.deletedAt).toBeLessThanOrEqual(after);
  });

  it("削除を優先する: 削除した後に届いた編集では、生き返らず、削除をもう一度差分に出す(送った端末が、受け損ねた削除を受け取るように)", async () => {
    const id = newId();
    await save(id, "消す");
    await remove(id);
    const deleted = await find(id);
    const since = await memosSeq();
    await save(id, "生き返らせたい");

    expect((await pull(since)).memos).toEqual([deleted]);
    expect(await find(id)).toEqual(deleted);
  });
});

describe("サーバにないメモの削除(DELETE)", () => {
  it("後から届いた作る変更でも、出てこない", async () => {
    const id = newId();
    await remove(id);
    await save(id, "遅れて届いた");
    expect(await find(id)).toMatchObject({ body: "", deletedAt: expect.any(Number) });
  });
});

describe("受け付ける値", () => {
  it("changeToken が UUID でなければ 400", async () => {
    await expectInvalid(await patchRaw(newId(), { ...memo, changeToken: "x" }));
    await expectInvalid(await patchRaw(newId(), { ...memo, changeToken: undefined }));
  });

  it("ID が UUID でなければ 400(PATCH・DELETE とも)", async () => {
    await expectInvalid(await patchRaw("not-a-uuid", memo));
    await expectInvalid(await callMemosApi("/not-a-uuid", { method: "DELETE" }));
  });

  // 値の決まり(ID・時刻・画像)の細かい所は、validate のテストで確かめている。ここは、それぞれに決まりを使っているか
  it("本文は上限ちょうどまで受け付け、1文字でも超えたら 400", async () => {
    expect((await patchRaw(newId(), { ...memo, body: "a".repeat(MAX_BODY_LENGTH) })).status).toBe(
      200,
    );
    await expectInvalid(
      await patchRaw(newId(), { ...memo, body: "a".repeat(MAX_BODY_LENGTH + 1) }),
    );
  });

  // 決めた動き。画面は空のメモを送らずに消すが、古い画面や送信待ちに残った編集から届いても害はないため、そのまま保存する
  it("本文が空でも受け付ける", async () => {
    expect((await patchRaw(newId(), { ...memo, body: "" })).status).toBe(200);
  });

  it.each([
    ["文字でない", 1],
    ["ない", undefined],
  ])("本文が%sなら 400", async (_, body) => {
    await expectInvalid(await patchRaw(newId(), { ...memo, body }));
  });

  it("知らない項目は無視する(端末から番号や削除の印は書き換えられない)", async () => {
    const id = newId();
    const since = await memosSeq();
    expect((await patchRaw(id, { ...memo, seq: 999_999, deletedAt: 5 })).status).toBe(200);

    expect((await pull(since)).memos).toEqual([{ id, ...fields, deletedAt: null }]);
    // 送った番号が使われていれば、その番号の直前からの差分に出る
    expect((await pull(999_998)).memos).toEqual([]);
  });

  it("画像は、合わさった枚数の上限ちょうどまで受け付け、1枚でも超えたら 400", async () => {
    const images = (count: number) => Array.from({ length: count }, () => image());
    expect((await patchRaw(newId(), { ...memo, images: images(MAX_MERGED_IMAGES) })).status).toBe(
      200,
    );
    await expectInvalid(
      await patchRaw(newId(), { ...memo, images: images(MAX_MERGED_IMAGES + 1) }),
    );
  });

  it("変えた画像の ID が UUID でなければ 400", async () => {
    await expectInvalid(await patchRaw(newId(), { ...memo, imageIds: ["x"] }));
  });

  it("変えた画像の ID は上限ちょうどまで受け付け、1つでも超えたら 400", async () => {
    const imageIds = Array.from({ length: MAX_CHANGED_IMAGES }, newId);
    expect((await patchRaw(newId(), { ...memo, imageIds })).status).toBe(200);
    await expectInvalid(await patchRaw(newId(), { ...memo, imageIds: [...imageIds, newId()] }));
  });

  it("同じ画像(同じ ID)を2度持つメモは 400", async () => {
    const twice = image();
    await expectInvalid(await patchRaw(newId(), { ...memo, images: [twice, image(), twice] }));
  });

  it.each([
    ["ない", undefined],
    ["null", null],
    ["並びでない", image()],
  ])("画像の一覧が%sなら 400", async (_, images) => {
    await expectInvalid(await patchRaw(newId(), { ...memo, images }));
  });

  it("画像の1枚が正しくなければ 400", async () => {
    await expectInvalid(await patchRaw(newId(), { ...memo, images: [image({ width: 0 })] }));
  });

  it.each([
    ["ない", undefined],
    ["並びでない", "body"],
    ["知らない名前を含む", ["body", "seq"]],
  ])("変えた項目の名前が%sなら 400", async (_, changed) => {
    await expectInvalid(await patchRaw(newId(), { ...memo, changed }));
  });

  it.each([
    ["createdAt", "負の数", -1],
    ["createdAt", "ない", undefined],
    ["updatedAt", "負の数", -1],
    ["updatedAt", "ない", undefined],
    ["trashedAt", "負の数", -1],
    ["trashedAt", "ない", undefined],
    ["categoryId", "UUID でない", "not-a-uuid"],
    ["categoryId", "ない", undefined],
  ])("%s が%sなら 400", async (key, _, value) => {
    await expectInvalid(await patchRaw(newId(), { ...memo, [key]: value }));
  });
});
