import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it, onTestFinished } from "vitest";
import { MEMO_FIELDS, type MemoPatchResponse } from "#shared/api";
import { MAX_IMAGES, type MemoImage } from "#shared/image";
import { MAX_BODY_LENGTH } from "#shared/memo";
import { signIn, newId, onOtherDevice } from "../test/api";
import { upload } from "../test/images";
import { put as putCategory, remove as removeCategory } from "../test/categories";
import { callMemosApi, find, memosSeq, pull, save, patchRaw, remove } from "../test/memos";
import { expectInvalid } from "../test/responses";
import { MEMOS_PER_PAGE } from "./memos";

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

describe("差分の受け取り(GET)", () => {
  it("since を省くと、削除したものも含めて初めから返す", async () => {
    const [kept, deleted] = [newId(), newId()];
    await save(kept, "残す");
    await save(deleted, "消す");
    await remove(deleted);

    const { memos } = await pull();
    expect(memos.find((m) => m.id === kept)).toMatchObject({ body: "残す", deletedAt: null });
    expect(memos.find((m) => m.id === deleted)?.deletedAt).toEqual(expect.any(Number));
  });

  it("since より後に変わったメモだけを、変わった順に返す", async () => {
    const [a, b, c] = [newId(), newId(), newId()];
    await save(a, "a");
    const since = await memosSeq();
    await save(c, "c");
    await save(b, "b");

    const { memos, seq } = await pull(since);
    expect(memos.map((m) => m.id)).toEqual([c, b]);
    // 返す番号は、次に受け取るときの since に使える(続けて受け取ると、もう何も返らない)
    expect((await pull(seq)).memos).toEqual([]);
  });

  it("変わったものがなければ空で、番号は since のまま", async () => {
    const since = await memosSeq();
    expect(await pull(since)).toEqual({ memos: [], seq: since, more: false });
  });

  it(`${MEMOS_PER_PAGE}件まで返し、続きが残っているかもしれないかを伝える`, async () => {
    const since = await memosSeq();
    // この後のテストは、全件が1ページに収まる前提で受け取るため、残さない
    onTestFinished(async () => {
      await env.DB.prepare("DELETE FROM memos WHERE seq > ?1").bind(since).run();
    });
    const ids = Array.from({ length: MEMOS_PER_PAGE + 1 }, newId);
    await env.DB.prepare(
      `INSERT INTO memos (id, body, created_at, updated_at, seq)
       SELECT value, '', 1, 1, ?1 + key + 1 FROM json_each(?2)`,
    )
      .bind(since, JSON.stringify(ids))
      .run();

    const first = await pull(since);
    expect(first.memos.map(({ id }) => id)).toEqual(ids.slice(0, MEMOS_PER_PAGE));
    expect(first.more).toBe(true);
    const rest = await pull(first.seq);
    expect(rest).toMatchObject({ memos: [{ id: ids.at(-1) }], more: false });
    // ちょうど上限の数が残っているときは、続きがあるかもしれないとし、次に空を返す
    const exact = await pull(since + 1);
    expect(exact).toMatchObject({ memos: { length: MEMOS_PER_PAGE }, more: true });
    expect(await pull(exact.seq)).toEqual({ memos: [], seq: exact.seq, more: false });
  });

  it("メモの形は画面の Memo と同じ名前で、中の番号(seq)は出さない", async () => {
    const id = newId();
    const since = await memosSeq();
    await save(id, "形", { createdAt: 10, updatedAt: 20 });

    const { memos } = await pull(since);
    expect(memos).toEqual([
      {
        id,
        body: "形",
        createdAt: 10,
        updatedAt: 20,
        trashedAt: null,
        categoryId: null,
        images: [],
        deletedAt: null,
      },
    ]);
  });
});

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

  // 値の決まり(ID・時刻・画像・since)の細かい所は、validate のテストで確かめている。ここは、それぞれに決まりを使っているか
  // 数字でないものは、数字に直す所で弾かれるため、負の数で確かめる
  it("since が負の数なら 400", async () => {
    await expectInvalid(await callMemosApi("?since=-1"));
  });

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

  it("画像は上限の枚数ちょうどまで受け付け、1枚でも超えたら 400", async () => {
    const images = (count: number) => Array.from({ length: count }, () => image());
    expect((await patchRaw(newId(), { ...memo, images: images(MAX_IMAGES) })).status).toBe(200);
    await expectInvalid(await patchRaw(newId(), { ...memo, images: images(MAX_IMAGES + 1) }));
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
