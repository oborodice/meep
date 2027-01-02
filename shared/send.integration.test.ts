import { openDB } from "idb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MEMO_FIELDS } from "./api";
import { DB_NAME, getImage, getOutbox } from "./db";
import { category, removeCategory, saveCategory } from "./test/categories";
import {
  entry,
  failNextWrite,
  getMemo,
  memo,
  removeMemo,
  saveMemo,
  saveMemoSent,
} from "./test/memos";
import { saveImage } from "./test/images";
import { memoImage } from "./test/memo";
import { server } from "./test/server";
import { silenceErrors } from "./test/console";
import { testLocks } from "./test/locks";
import { UUID } from "./test/uuid";

// ロックは、本物をテストごとに分けて渡す(失敗したテストが持ったまま終わったロックを、後のテストが待たないように)
beforeEach(() => {
  vi.stubGlobal("navigator", { locks: testLocks });
});

// 最後に送れなかった画像をファイルの中に覚えるため、テストごとに読み込み直す
let sendAll: typeof import("./send").sendAll;
let withSendLock: typeof import("./send").withSendLock;
let onSendResult: typeof import("./send").onSendResult;
beforeEach(async () => {
  vi.resetModules();
  ({ sendAll, withSendLock, onSendResult } = await import("./send"));
});

// ロックを待っている数
async function waitingForLock(): Promise<number> {
  return (await navigator.locks.query()).pending?.length ?? 0;
}

// 送信待ちは ID の順に読まれるため、同じ種類のもの同士は、どのテストも a・b・c の順に送る。
// 同じ種類の中の順番は決まりではない(別々のメモ同士は、どちらを先に送っても結果が変わらない)が、どこで止まったか・何が先に起きたかを確かめるのに使う

describe("送り終えたもの", () => {
  it("メモの送信待ち(patch)は、最新の中身を PATCH で送り、送信待ちから消す", async () => {
    const sent = server();
    // どの項目も既定と違う値にする(送る処理が項目を落として既定の値を送っても、気づけるように)
    const latest = memo("a", "2回目", {
      createdAt: 10,
      updatedAt: 20,
      trashedAt: 30,
      categoryId: "c1",
      images: [
        { id: "i1", width: 1600, height: 1200, type: "image/webp" },
        { id: "i2", width: 300, height: 400, type: "image/webp" },
      ],
    });
    await saveMemo(memo("a", "1回目"));
    await saveMemo(latest);

    await sendAll();
    expect(sent.requests()).toEqual(["PATCH /api/app/memos/a"]);
    const { id: _id, ...fields } = latest;
    // 新しいメモのため、全部の項目を変えたとして送る
    expect(sent.bodies()).toEqual([
      {
        ...fields,
        changed: [...MEMO_FIELDS],
        imageIds: ["i1", "i2"],
        changeToken: expect.stringMatching(UUID),
      },
    ]);
    // ないとサーバが 400 を返し、送り直しても直らないとして捨てられてしまう
    expect(sent.contentTypes()).toEqual(["application/json"]);
    expect(await getOutbox()).toEqual([]);
  });

  it("delete は、DELETE で送り、送信待ちから消す", async () => {
    const sent = server();
    await saveMemo(memo("a"));
    await removeMemo("a");

    await sendAll();
    expect(sent.requests()).toEqual(["DELETE /api/app/memos/a"]);
    expect(await getOutbox()).toEqual([]);
  });

  it("送信待ちが何件あっても、全部送る(順番は問わない)", async () => {
    const sent = server();
    await saveMemo(memo("a"));
    await saveMemo(memo("b"));
    await saveMemo(memo("c"));
    await removeMemo("b");

    await sendAll();
    expect(sent.requests().toSorted()).toEqual([
      "DELETE /api/app/memos/b",
      "PATCH /api/app/memos/a",
      "PATCH /api/app/memos/c",
    ]);
    expect(await getOutbox()).toEqual([]);
  });
});

describe("カテゴリ", () => {
  it("カテゴリの送信待ち(put)は、最新の中身を PUT で送り、送信待ちから消す", async () => {
    const sent = server();
    await saveCategory(category("c", "1回目", { position: 2, createdAt: 10, updatedAt: 20 }));

    await sendAll();
    expect(sent.requests()).toEqual(["PUT /api/app/categories/c"]);
    expect(sent.bodies()).toEqual([
      {
        name: "1回目",
        position: 2,
        createdAt: 10,
        updatedAt: 20,
        changeToken: expect.stringMatching(UUID),
      },
    ]);
    expect(sent.contentTypes()).toEqual(["application/json"]);
    expect(await getOutbox()).toEqual([]);
  });

  it("delete は、カテゴリの API に DELETE で送り、送信待ちから消す", async () => {
    const sent = server();
    await saveCategory(category("c"));
    await removeCategory("c");

    await sendAll();
    expect(sent.requests()).toEqual(["DELETE /api/app/categories/c"]);
    expect(await getOutbox()).toEqual([]);
  });
});

describe("送る順番", () => {
  // メモが先に届くと、ほかの端末が、まだない画像を読みに行ったり、知らないカテゴリのメモを未分類に出したりする
  it("ID の順に関わらず、カテゴリの作成と変更・画像を待たないメモ・画像・その画像の付いたメモ・カテゴリの削除の順に送る", async () => {
    const sent = server();
    // 送信待ちは ID の順に読まれるため、先に送るものほど ID を後ろにする
    await saveCategory(category("d"));
    await removeCategory("d");
    await saveMemo(memo("e", "e", { categoryId: "y", images: [memoImage("z")] }));
    await saveMemo(memo("f", "f", { categoryId: "y" }));
    await saveCategory(category("y"));
    await saveImage("z");

    await sendAll();
    expect(sent.requests()).toEqual([
      "PUT /api/app/categories/y",
      "PATCH /api/app/memos/f",
      "PUT /api/app/images/z/large",
      "PUT /api/app/images/z/thumb",
      "PATCH /api/app/memos/e",
      "DELETE /api/app/categories/d",
    ]);
  });

  // メモは送る瞬間の中身を送るため、画像を置いている間に付けた画像も、メモより先に送らないといけない
  it("画像を送っている間に付けた画像も、メモより先に送る", async () => {
    const sent = server(async (url) => {
      if (url.endsWith("/x/large")) {
        await saveImage("y");
        await saveMemo(memo("a", "a", { images: [memoImage("x"), memoImage("y")] }));
      }
      return 204;
    });
    await saveImage("x");
    await saveMemo(memo("a", "a", { images: [memoImage("x")] }));

    // 間に付けた画像は次の送信で送り、メモもそれを待つ
    await sendAll();
    await sendAll();
    expect(sent.requests()).toEqual([
      "PUT /api/app/images/x/large",
      "PUT /api/app/images/x/thumb",
      "PUT /api/app/images/y/large",
      "PUT /api/app/images/y/thumb",
      "PATCH /api/app/memos/a",
    ]);
    expect(await getOutbox()).toEqual([]);
  });

  it("画像を送っている間に作ったカテゴリも、そこに移したメモより先に送る", async () => {
    const sent = server(async (url) => {
      if (url.endsWith("/x/large")) {
        await saveCategory(category("c"));
        await saveMemo(memo("a", "a", { images: [memoImage("x")], categoryId: "c" }));
      }
      return 204;
    });
    await saveImage("x");
    await saveMemo(memo("a", "a", { images: [memoImage("x")] }));

    await sendAll();
    expect(sent.requests()).toEqual([
      "PUT /api/app/images/x/large",
      "PUT /api/app/images/x/thumb",
      "PUT /api/app/categories/c",
      "PATCH /api/app/memos/a",
    ]);
    expect(await getOutbox()).toEqual([]);
  });
});

describe("同時に送る", () => {
  it("2か所から同時に送っても、重ならず、後の方は先の方が終わってから送る(同じものを2度送らない)", async () => {
    // 1件送るごとに、そのときロックを待っている数
    const waiting: number[] = [];
    const sent = server(async () => {
      waiting.push(await waitingForLock());
      return 204;
    });
    await saveMemo(memo("a"));
    await saveMemo(memo("b"));

    await Promise.all([sendAll(), sendAll()]);
    // 先の方が送っている間、後の方はずっとロックを待っている
    expect(waiting).toEqual([1, 1]);
    expect(sent.requests()).toEqual(["PATCH /api/app/memos/a", "PATCH /api/app/memos/b"]);
  });

  // 後の方がやめてしまうと、先の方が送信待ちを読んだ後に積まれた変更を、ほかのタブからは誰も送らない
  it("後の方は、やめずに待ち、先の方が送っている間に積まれた変更を送る", async () => {
    const sent = server(async (url) => {
      if (url.endsWith("/a")) await saveMemo(memo("c"));
      return 204;
    });
    await saveMemo(memo("a"));

    await Promise.all([sendAll(), sendAll()]);
    expect(sent.requests()).toEqual(["PATCH /api/app/memos/a", "PATCH /api/app/memos/c"]);
    expect(await getOutbox()).toEqual([]);
  });

  it("先の方が失敗しても、後の方は送る(失敗でロックが残らない)", async () => {
    let first = true;
    const sent = server(() => {
      const status = first ? 500 : 204;
      first = false;
      return status;
    });
    await saveMemo(memo("a"));

    const results = await Promise.allSettled([sendAll(), sendAll()]);
    expect(results.map(({ status }) => status)).toEqual(["rejected", "fulfilled"]);
    expect(sent.requests()).toEqual(["PATCH /api/app/memos/a", "PATCH /api/app/memos/a"]);
    expect(await getOutbox()).toEqual([]);
  });
});

describe("送ることと重ねずに行う(withSendLock。受け取りに使う)", () => {
  it("行っている間は送らずに待ち、終えてから送る。行った結果を返す", async () => {
    const sent = server(() => 204);
    await saveMemo(memo("a"));
    const { promise: done, resolve: finish } = Promise.withResolvers<void>();
    const task = withSendLock(async () => {
      await done;
      return "受け取った";
    });

    const sending = sendAll();
    expect(await waitingForLock()).toBe(1);
    expect(sent.requests()).toEqual([]);

    finish();
    expect(await task).toBe("受け取った");
    await sending;
    expect(sent.requests()).toEqual(["PATCH /api/app/memos/a"]);
  });
});

describe("サーバに置かれていない画像", () => {
  // メモの応答で、置かれていない画像を返すサーバ(1回目だけ。送り直した後は置かれている)
  function serverMissing(ids: string[]) {
    let answered = false;
    return server((url) => {
      if (!url.includes("/memos/") || answered) return 204;
      answered = true;
      return Response.json({ missingImages: ids });
    });
  }

  // 前に送った画像が、メモが届く前に、サーバの掃除で消えていたとき
  it("メモの応答で返った画像を積み直し、ほかの画像を送り終えた後に、同じ送信の中で送り直す", async () => {
    const sent = serverMissing(["x"]);
    await saveImage("x");
    await saveImage("y");
    await saveMemo(memo("a", "a", { images: [memoImage("x")] }));

    await sendAll();
    expect(sent.requests()).toEqual([
      "PUT /api/app/images/x/large",
      "PUT /api/app/images/x/thumb",
      "PATCH /api/app/memos/a",
      "PUT /api/app/images/y/large",
      "PUT /api/app/images/y/thumb",
      "PUT /api/app/images/x/large",
      "PUT /api/app/images/x/thumb",
    ]);
    expect(await getOutbox()).toEqual([]);
  });

  // 積み直す前に止まる(画面を閉じた等)のと同じ所で、積み直しを失敗させる
  it("画像を積み直せなければ、メモの送信待ちを残して止まる(次に送るときに、また画像を頼まれるように)", async () => {
    server((url) => {
      if (!url.includes("/memos/")) return 204;
      failNextWrite();
      return Response.json({ missingImages: ["x"] });
    });
    await saveImage("x");
    await saveMemo(memo("a", "a", { images: [memoImage("x")] }));

    await expect(sendAll()).rejects.toMatchObject({ name: "AbortError" });
    expect(await getOutbox()).toMatchObject([entry("a", "patch")]);
  });

  it("後に送ったメモが画像を頼まなくても、積み直した画像を、同じ送信の中で送る", async () => {
    const sent = server((url) =>
      url.endsWith("/memos/a") ? Response.json({ missingImages: ["x"] }) : 204,
    );
    await saveImage("x");
    await saveMemo(memo("a", "a", { images: [memoImage("x")] }));
    await saveMemo(memo("b", "b", { images: [memoImage("x")] }));

    await sendAll();
    expect(sent.requests().slice(3)).toEqual([
      "PATCH /api/app/memos/b",
      "PUT /api/app/images/x/large",
      "PUT /api/app/images/x/thumb",
    ]);
  });

  it("積み直した画像を送れなければ、残して失敗とする(同じ送信の中で送り直し続けない)", async () => {
    let puts = 0;
    const sent = server((url) => {
      if (url.includes("/memos/")) return Response.json({ missingImages: ["x"] });
      puts += 1;
      return puts > 2 ? 500 : 204;
    });
    await saveImage("x");
    await saveMemo(memo("a", "a", { images: [memoImage("x")] }));

    await expect(sendAll()).rejects.toThrow("images put x (500)");
    expect(sent.requests().slice(3)).toEqual(["PUT /api/app/images/x/large"]);
    expect(await getOutbox()).toEqual([entry("x", "put", "images")]);
  });

  it("端末に残っていない画像は、積み直さず、送り終える", async () => {
    const sent = serverMissing(["absent"]);
    await saveMemo(memo("a", "a", { images: [memoImage("absent")] }));

    await sendAll();
    expect(sent.requests()).toEqual(["PATCH /api/app/memos/a"]);
    expect(await getOutbox()).toEqual([]);
  });
});

describe("変えた項目", () => {
  it("送り終えたメモを直すと、変えた項目の名前を添えて送る(中身は全部の項目)", async () => {
    const sent = server();
    await saveMemoSent(memo("a", "前"));
    const trashed = memo("a", "前", { trashedAt: 5 });
    await saveMemo(trashed);

    await sendAll();
    const { id: _id, ...fields } = trashed;
    expect(sent.bodies()).toMatchObject([{ ...fields, changed: ["trashedAt"] }]);
  });
});

describe("送れなかったもの", () => {
  it("400 は、送り直しても直らないため、記録して捨て、後ろを続けて送る", async () => {
    const error = silenceErrors();
    const sent = server((url) => (url.endsWith("/a") ? 400 : 204));
    await saveMemo(memo("a"));
    await saveMemo(memo("b"));

    await sendAll();
    expect(sent.requests()).toEqual(["PATCH /api/app/memos/a", "PATCH /api/app/memos/b"]);
    expect(error).toHaveBeenCalledWith("Dropped outbox entry: memos patch a (400)");
    expect(await getOutbox()).toEqual([]);
  });

  it.each([
    ["401 は、サインインすれば", 401, "UnauthorizedError"],
    ["409(画面が古い)は、新しい版にすれば", 409, "OutdatedError"],
  ])("%s送れるため、残して止まる(後ろも送らない)", async (_, status, name) => {
    const sent = server(() => status);
    await saveMemo(memo("a"));
    await saveMemo(memo("b"));

    await expect(sendAll()).rejects.toMatchObject({ name });
    expect(sent.requests()).toEqual(["PATCH /api/app/memos/a"]);
    expect(await getOutbox()).toMatchObject([entry("a", "patch"), entry("b", "patch")]);
  });

  // 400 以外の 4xx は、Cloudflare が上限・混雑等で返すもので、待てば通りうる
  it.each([500, 429, 403, 404, 408])(
    "%d は、送り直せば直るかもしれないため、残して止まる(後ろも送らない)",
    async (status) => {
      const sent = server(() => status);
      await saveMemo(memo("a"));
      await saveMemo(memo("b"));

      await expect(sendAll()).rejects.toThrow(
        `Failed to send outbox entry: memos patch a (${status})`,
      );
      expect(sent.requests()).toEqual(["PATCH /api/app/memos/a"]);
      expect(await getOutbox()).toMatchObject([entry("a", "patch"), entry("b", "patch")]);
    },
  );

  it("通信の失敗も、残して止まる", async () => {
    server(() => {
      throw new TypeError("Failed to fetch");
    });
    await saveMemo(memo("a"));

    await expect(sendAll()).rejects.toThrow("Failed to fetch");
    expect(await getOutbox()).toMatchObject([entry("a", "patch")]);
  });
});

// 付けた・外した画像を覚えない版(v0.2.0 まで)が積んだもの。一覧を丸ごと変えたこととして送る(imageIds を添えない。サーバは、一覧を丸ごと書き換える)
describe("前の版が送信待ちに残した、画像の変更", () => {
  const withImages = (...ids: string[]) => memo("a", "a", { images: ids.map(memoImage) });
  // 送り終えたメモの画像を x だけにした変更を、前の版の形で積む。送りかけていれば、attempted
  async function queueOldChange(
    attempted: boolean,
    changed = ["images", "updatedAt"],
  ): Promise<void> {
    await saveMemoSent(withImages("old"));
    await saveMemo(withImages("x"));
    const [{ id, store, op, token, queuedAt }] = await getOutbox();
    const attempt = attempted && { attempt: { token, changed } };
    const db = await openDB(DB_NAME);
    await db.put("outbox", { id, store, op, token, queuedAt, changed, ...attempt });
    db.close();
  }

  it.each([false, true])("丸ごとの一覧として送る(送りかけていたか: %s)", async (attempted) => {
    const sent = server();
    await queueOldChange(attempted);
    await sendAll();
    const [body, ...rest] = sent.bodies();
    expect(body).toMatchObject({ images: [memoImage("x")], changed: ["images", "updatedAt"] });
    expect(body).not.toHaveProperty("imageIds");
    expect(rest).toEqual([]);
    expect(await getOutbox()).toEqual([]);
  });

  it.each([false, true])(
    "送る前に新しい版で画像を付けたら、その画像も、丸ごとの一覧で送る(送りかけていたか: %s)",
    async (attempted) => {
      const sent = server();
      await queueOldChange(attempted);
      await saveMemo(withImages("x", "y"));
      await sendAll();
      const last = sent.bodies().at(-1);
      expect(last).toMatchObject({ images: [memoImage("x"), memoImage("y")] });
      expect(last.changed).toContain("images");
      expect(last).not.toHaveProperty("imageIds");
      expect(await getOutbox()).toEqual([]);
    },
  );

  // もう一度、新しい印で丸ごと送ると、その間にほかの端末が付けた画像を消す
  it("送りかけた後に、前の版で本文を直していたら、一覧を丸ごと送るのは1度だけにする", async () => {
    const sent = server();
    await queueOldChange(true, ["images"]);
    const db = await openDB(DB_NAME);
    const entry = await db.get("outbox", "a");
    await db.put("outbox", { ...entry, token: crypto.randomUUID(), changed: ["body", "images"] });
    db.close();
    await sendAll();
    expect(sent.bodies().map((body) => body.changed)).toEqual([["images"], ["body"]]);
  });

  it.each([false, true])(
    "前の版で直したのが本文だけなら、新しい版で付けた画像だけを送る(送りかけていたか: %s)",
    async (attempted) => {
      const sent = server();
      await queueOldChange(attempted, ["body"]);
      await saveMemo(withImages("x", "y"));
      await sendAll();
      const last = sent.bodies().at(-1);
      expect(last.changed).toContain("images");
      expect(last.imageIds).toEqual(["y"]);
    },
  );
});

// 更新ボタンは押したタブだけを読み込み直すため、画像ごとに覚えない古いタブが、しばらく並んで動く
describe("古いタブが、新しいタブの積んだ画像の変更に触れたとき", () => {
  const withImages = (...ids: string[]) => memo("a", "a", { images: ids.map(memoImage) });
  // 古いタブがするように、送信待ちを書き換える
  async function rewrite(change: (entry: Record<string, unknown>) => void): Promise<void> {
    const db = await openDB(DB_NAME);
    const entry = await db.get("outbox", "a");
    change(entry);
    await db.put("outbox", entry);
    db.close();
  }

  it("古いタブが送りかけて断られても、変えた画像だけを送る", async () => {
    const sent = server();
    await saveMemoSent(withImages("old"));
    await saveMemo(withImages("old", "x"));
    await rewrite((entry) => {
      entry.attempt = { token: entry.token, changed: entry.changed };
    });
    await sendAll();
    expect(sent.bodies()).toMatchObject([{ changed: ["images"], imageIds: ["x"] }]);
  });

  it("古いタブが送りかけて届かなかった後に、また画像を付けても、どちらも、変えた画像だけを送る", async () => {
    const sent = server();
    await saveMemoSent(withImages("old"));
    await saveMemo(withImages("old", "x"));
    await rewrite((entry) => {
      entry.attempt = { token: entry.token, changed: entry.changed };
    });
    await saveMemo(withImages("old", "x", "y"));
    await sendAll();
    expect(sent.bodies().map(({ imageIds }) => imageIds)).toEqual([["x"], ["y"]]);
    expect(await getOutbox()).toEqual([]);
  });

  it("送りかけた後に画像を付け、古いタブが本文を直しても、その画像を送る(どれを変えたか分からないため、丸ごと)", async () => {
    let lost = true;
    const sent = server(() => {
      if (lost) throw new TypeError("Failed to fetch");
      return 204;
    });
    await saveMemoSent(withImages("z"));
    await saveMemo(withImages());
    await expect(sendAll()).rejects.toThrow("Failed to fetch");
    await saveMemo(withImages("y"));
    await rewrite((entry) => {
      delete entry.imageIds;
      entry.changed = ["body", "images"];
      entry.token = crypto.randomUUID();
    });
    lost = false;
    await sendAll();
    const last = sent.bodies().at(-1);
    expect(last).toMatchObject({ changed: ["body", "images"], images: [memoImage("y")] });
    expect(last).not.toHaveProperty("imageIds");
  });
});

// サーバは、同じ印(changeToken)の変更を2度は書かない。届いていたかは、端末には分からない
describe("応答が届かなかった変更", () => {
  // 応答が届かないサーバ。recover を呼ぶと、応答が届くようになる
  function unansweringServer() {
    let lost = true;
    const sent = server(() => {
      if (lost) throw new TypeError("Failed to fetch");
      return 204;
    });
    return { sent, recover: () => (lost = false) };
  }
  const sendWithoutAnswer = () => expect(sendAll()).rejects.toThrow("Failed to fetch");
  // 送った変更の印と、変えた項目
  const changes = (sent: ReturnType<typeof server>) =>
    sent.bodies().map(({ changeToken, changed }) => ({ changeToken, changed }));

  it.each([
    ["メモ", () => saveMemo(memo("a")), () => saveMemo(memo("a", "次"))],
    ["カテゴリ", () => saveCategory(category("a")), () => saveCategory(category("a", "次"))],
  ])("%sを何度送り直しても、同じ印で送る。次の変更は、別の印で送る", async (_, save, edit) => {
    const { sent, recover } = unansweringServer();
    await save();
    await sendWithoutAnswer();
    await sendWithoutAnswer();
    recover();
    await sendAll();
    await edit();
    await sendAll();

    const [first, second, third, next] = sent.bodies();
    expect([second, third]).toEqual([first, first]);
    expect(next.changeToken).not.toBe(first.changeToken);
    expect(await getOutbox()).toEqual([]);
  });

  // まとめて1つの変更として送ると、手元で変えていない本文まで、ほかの端末の変更を戻してしまう
  it("その後に手元で変えたら、前の変更を同じ印で送り直してから、後で変えた項目だけを別の印で送る", async () => {
    const { sent, recover } = unansweringServer();
    await saveMemo(memo("a", "書いた"));
    await sendWithoutAnswer();
    await saveMemo(memo("a", "書いた", { trashedAt: 5 }));
    await sendWithoutAnswer();
    await saveMemo(memo("a", "書いた", { trashedAt: 5, categoryId: "c" }));
    recover();
    await sendAll();

    const [first, second, third, next] = changes(sent);
    expect(first.changed).toEqual([...MEMO_FIELDS]);
    expect(second).toEqual({
      changeToken: first.changeToken,
      changed: MEMO_FIELDS.filter((field) => field !== "trashedAt"),
    });
    expect(third).toEqual({
      changeToken: first.changeToken,
      changed: ["body", "createdAt", "updatedAt", "images"],
    });
    expect(next.changeToken).not.toBe(first.changeToken);
    expect(next.changed).toEqual(["trashedAt", "categoryId"]);
    expect(await getOutbox()).toEqual([]);
  });

  // 後の変更にまとめると、その間にほかの端末が外した画像が戻る
  it("画像を付けた変更の後に、また画像を付け外ししたら、前の画像は同じ印で、後の画像だけを別の印で送る", async () => {
    const { sent, recover } = unansweringServer();
    const withImages = (...ids: string[]) => memo("a", "a", { images: ids.map(memoImage) });
    await saveMemoSent(withImages("old"));
    await saveMemo(withImages("old", "x", "y"));
    await sendWithoutAnswer();
    await saveMemo(withImages("x", "z"));
    recover();
    await sendAll();

    const [first, again, next, ...rest] = sent.bodies();
    expect(first).toMatchObject({ changed: ["images"], imageIds: ["x", "y"] });
    expect(again).toMatchObject({ changeToken: first.changeToken, imageIds: ["x"] });
    expect(again.changed).toEqual(["images"]);
    expect(next).toMatchObject({ changed: ["images"], imageIds: ["y", "old", "z"] });
    expect(next.changeToken).not.toBe(first.changeToken);
    expect(rest).toEqual([]);
    expect(await getOutbox()).toEqual([]);
  });

  it("前の変更の項目を、手元で全部変え直していたら、後の変更だけを送る", async () => {
    const { sent, recover } = unansweringServer();
    await saveMemoSent(memo("a", "前"));
    await saveMemo(memo("a", "直した"));
    await sendWithoutAnswer();
    await saveMemo(memo("a", "また直した"));
    recover();
    await sendAll();

    const [first, next, ...rest] = sent.bodies();
    expect(next).toMatchObject({ body: "また直した", changed: ["body"] });
    expect(next.changeToken).not.toBe(first.changeToken);
    expect(rest).toEqual([]);
  });

  it("その後に同じ内容で保存し直しただけなら、前の変更だけを送り直す", async () => {
    const { sent, recover } = unansweringServer();
    await saveMemo(memo("a"));
    await sendWithoutAnswer();
    await saveMemo(memo("a"));
    recover();
    await sendAll();

    const [first, ...rest] = sent.bodies();
    expect(rest).toEqual([first]);
    expect(await getOutbox()).toEqual([]);
  });

  it("その後に手元で消したら、削除だけを送る", async () => {
    const { sent, recover } = unansweringServer();
    await saveMemo(memo("a"));
    await sendWithoutAnswer();
    await removeMemo("a");
    recover();
    await sendAll();

    expect(sent.requests().slice(1)).toEqual(["DELETE /api/app/memos/a"]);
  });

  it("送り直しの応答で返った、置かれていない画像も、送り直す", async () => {
    let answer: () => Response = () => {
      throw new TypeError("Failed to fetch");
    };
    const sent = server((url) => (url.includes("/memos/") ? answer() : 204));
    const images = [memoImage("x")];
    await saveImage("x");
    await saveMemo(memo("a", "a", { images }));
    await sendWithoutAnswer();
    await saveMemo(memo("a", "a", { images, trashedAt: 5 }));
    answer = () => {
      answer = () => Response.json({ missingImages: [] });
      return Response.json({ missingImages: ["x"] });
    };
    await sendAll();

    expect(sent.requests().slice(3)).toEqual([
      "PATCH /api/app/memos/a",
      "PATCH /api/app/memos/a",
      "PUT /api/app/images/x/large",
      "PUT /api/app/images/x/thumb",
    ]);
  });

  // 容量の不足で覚えられないときに止めると、空きができるまで何も送れなくなる
  it("送りかけたと覚えられなくても、送る", async () => {
    silenceErrors();
    const sent = server();
    await saveMemo(memo("a"));
    failNextWrite();

    await sendAll();
    expect(sent.requests()).toEqual(["PATCH /api/app/memos/a"]);
    expect(await getOutbox()).toEqual([]);
  });
});

describe("送っている間の変化", () => {
  it("送っている間に変えた項目だけを、次に送る(送り終えた項目は、もう一度送らない)", async () => {
    const images = [memoImage("x")];
    const sent = server(async () => {
      await saveMemo(memo("a", "a", { images, trashedAt: 5 }));
      return 204;
    });
    await saveMemo(memo("a", "a", { images }));

    await sendAll();
    await sendAll();
    expect(sent.bodies().map(({ changed }) => changed)).toEqual([[...MEMO_FIELDS], ["trashedAt"]]);
  });

  it("送っている間に同じメモが編集されたら、送り終えても送信待ちを消さない(次に送る)", async () => {
    server(async () => {
      await saveMemo(memo("a", "送っている間の編集"));
      return 204;
    });
    await saveMemo(memo("a", "送ったもの"));

    await sendAll();
    expect(await getOutbox()).toEqual([entry("a", "patch")]);
    expect(await getMemo("a")).toEqual(memo("a", "送っている間の編集"));
  });

  it("送信待ちを読んだ後にメモが消されていたら、送らずに次へ進む(削除の送信待ちは残り、次に送る)", async () => {
    const sent = server(async (url) => {
      if (url.endsWith("/a")) await removeMemo("b");
      return 204;
    });
    await saveMemo(memo("a"));
    await saveMemo(memo("b"));
    await saveMemo(memo("c"));

    await sendAll();
    expect(sent.requests()).toEqual(["PATCH /api/app/memos/a", "PATCH /api/app/memos/c"]);
    expect(await getOutbox()).toEqual([entry("b", "delete")]);
  });

  it("送信待ちを読んだ後にカテゴリが消されていたら、送らずに次へ進む(削除の送信待ちは残り、次に送る)", async () => {
    const sent = server(async (url) => {
      if (url.endsWith("/a")) await removeCategory("b");
      return 204;
    });
    await saveCategory(category("a"));
    await saveCategory(category("b"));
    await saveCategory(category("c"));

    await sendAll();
    expect(sent.requests()).toEqual(["PUT /api/app/categories/a", "PUT /api/app/categories/c"]);
    expect(await getOutbox()).toEqual([entry("b", "delete", "categories")]);
  });

  it("送信待ちを読んだ後に画像が外されていたら、送らずに次へ進む(外したときに、送信待ちからも外れている)", async () => {
    const sent = server(async (url) => {
      if (url.endsWith("/x/large")) await saveMemo(memo("a", "a", { images: [memoImage("x")] }));
      return 204;
    });
    await saveImage("x");
    await saveImage("y");
    await saveMemo(memo("a", "a", { images: [memoImage("x"), memoImage("y")] }));

    await sendAll();
    expect(sent.requests()).toEqual([
      "PUT /api/app/images/x/large",
      "PUT /api/app/images/x/thumb",
      "PATCH /api/app/memos/a",
    ]);
    // 外した画像の送信待ちはない。メモは画像を送っている間に直したため、メモの前に読み直して、直した後の送信待ちを送る
    expect(await getOutbox()).toEqual([]);
  });
});

describe("画像", () => {
  it("大きい画像とサムネイルを、それぞれ PUT で中身のまま送り、送信待ちから消す", async () => {
    const sent = server();
    await saveImage("i");

    await sendAll();
    expect(sent.requests()).toEqual(["PUT /api/app/images/i/large", "PUT /api/app/images/i/thumb"]);
    // Blob は toEqual では中身を比べないため、中身(text)で確かめる
    const bodies = await Promise.all(sent.rawBodies().map((body) => (body as Blob).text()));
    expect(bodies).toEqual(["i-large", "i-thumb"]);
    expect(sent.contentTypes()).toEqual(["image/webp", "image/webp"]);
    expect(await getOutbox()).toEqual([]);
  });

  // 決めた動き。自分で付けた画像は、オフラインでも大きく見られるよう、送った後も端末に残す
  it.each([
    ["送り終えても", 204],
    ["400 で捨てても", 400],
  ])("%s、端末の画像は消さない", async (_, status) => {
    silenceErrors();
    server(() => status);
    await saveImage("i");

    await sendAll();
    expect(await getOutbox()).toEqual([]);
    expect(await (await getImage("i", "large"))?.text()).toBe("i-large");
    expect(await (await getImage("i", "thumb"))?.text()).toBe("i-thumb");
  });

  it("大きい画像が 400 なら、サムネイルは送らずに記録して捨て、その画像の付いたメモを続けて送る", async () => {
    const error = silenceErrors();
    const sent = server((url) => (url.endsWith("/i/large") ? 400 : 204));
    await saveImage("i");
    await saveMemo(memo("a", "a", { images: [memoImage("i")] }));

    await sendAll();
    expect(sent.requests()).toEqual(["PUT /api/app/images/i/large", "PATCH /api/app/memos/a"]);
    expect(error).toHaveBeenCalledWith("Dropped outbox entry: images put i (400)");
    expect(await getOutbox()).toEqual([]);
  });

  it("サムネイルが 500 なら、その画像とそれが付いたメモを残し、ほかのメモは送ってから失敗とする。送り直すと、大きい画像から送り直す", async () => {
    let failing = true;
    const sent = server((url) => (failing && url.endsWith("/i/thumb") ? 500 : 204));
    await saveImage("i");
    await saveMemo(memo("a", "a", { images: [memoImage("i")] }));
    await saveMemo(memo("b"));

    await expect(sendAll()).rejects.toThrow("Failed to send outbox entry: images put i (500)");
    expect(sent.requests()).toEqual([
      "PATCH /api/app/memos/b",
      "PUT /api/app/images/i/large",
      "PUT /api/app/images/i/thumb",
    ]);
    expect(await getOutbox()).toEqual([entry("a", "patch"), entry("i", "put", "images")]);

    failing = false;
    await sendAll();
    expect(sent.requests().slice(3)).toEqual([
      "PUT /api/app/images/i/large",
      "PUT /api/app/images/i/thumb",
      "PATCH /api/app/memos/a",
    ]);
    expect(await getOutbox()).toEqual([]);
  });

  it("どのメモも待っていない画像があっても、カテゴリの削除を先に送る", async () => {
    const sent = server();
    await saveImage("i");
    await saveCategory(category("c"));
    await removeCategory("c");

    await sendAll();
    expect(sent.requests()).toEqual([
      "DELETE /api/app/categories/c",
      "PUT /api/app/images/i/large",
      "PUT /api/app/images/i/thumb",
    ]);
  });

  // 遅い回線では、全部の画像を送り終えるまでに何分もかかる
  it("画像を1枚送るたびに、その画像を待っていたメモと、送っている間に書いたメモを送る", async () => {
    const sent = server(async (url) => {
      if (url.endsWith("/i/large")) await saveMemo(memo("c"));
      return 204;
    });
    await saveImage("i");
    await saveImage("j");
    await saveMemo(memo("a", "a", { images: [memoImage("i")] }));
    await saveMemo(memo("b", "b", { images: [memoImage("j")] }));

    await sendAll();
    expect(sent.requests()).toEqual([
      "PUT /api/app/images/i/large",
      "PUT /api/app/images/i/thumb",
      "PATCH /api/app/memos/a",
      "PATCH /api/app/memos/c",
      "PUT /api/app/images/j/large",
      "PUT /api/app/images/j/thumb",
      "PATCH /api/app/memos/b",
    ]);
  });

  // 1枚ごとに打ち切りまで待つと、何分もロックを持ち続け、その間、どのタブも送ることも受け取ることもできない
  it.each([
    ["通信の失敗", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["500", () => 500],
  ])(
    "画像が%sで送れなければ、残りの画像は送らない。送っている間に書いたメモは送る",
    async (_, fail) => {
      const sent = server(async (url) => {
        if (!url.includes("/images/")) return 204;
        await saveMemo(memo("b"));
        return fail();
      });
      await saveImage("i");
      await saveImage("j");
      await saveMemo(memo("a", "a", { images: [memoImage("j")] }));

      await expect(sendAll()).rejects.toThrow("Failed to");
      expect(sent.requests()).toEqual(["PUT /api/app/images/i/large", "PATCH /api/app/memos/b"]);
      expect(await getOutbox()).toEqual([
        entry("a", "patch"),
        entry("i", "put", "images"),
        entry("j", "put", "images"),
      ]);
    },
  );

  // たいていは通信かサーバの不調で、大きい画像まで試すと、送れないと分かるまでが延びる
  it("画像を待たないメモを送れなければ、画像も送らない", async () => {
    const sent = server((url) => (url.includes("/memos/") ? 500 : 204));
    await saveImage("i");
    await saveMemo(memo("a"));

    await expect(sendAll()).rejects.toThrow("memos patch a (500)");
    expect(sent.requests()).toEqual(["PATCH /api/app/memos/a"]);
    expect(await getOutbox()).toMatchObject([entry("a", "patch"), entry("i", "put", "images")]);
  });

  it("送れない画像が何枚あっても、送り直すたびに次の画像から送り、ほかの画像とそれが付いたメモは送れる", async () => {
    const sent = server((url) => (/\/images\/[ik]\//.test(url) ? 500 : 204));
    for (const id of ["i", "j", "k", "l"]) await saveImage(id);
    await saveMemo(memo("a", "a", { images: [memoImage("j")] }));
    await saveMemo(memo("b", "b", { images: [memoImage("l")] }));

    for (const failed of ["i", "k", "i", "k"]) {
      await expect(sendAll()).rejects.toThrow(`images put ${failed} (500)`);
    }
    expect(sent.requests()).toEqual([
      "PUT /api/app/images/i/large",
      "PUT /api/app/images/j/large",
      "PUT /api/app/images/j/thumb",
      "PATCH /api/app/memos/a",
      "PUT /api/app/images/k/large",
      "PUT /api/app/images/l/large",
      "PUT /api/app/images/l/thumb",
      "PATCH /api/app/memos/b",
      "PUT /api/app/images/i/large",
      "PUT /api/app/images/k/large",
    ]);
  });

  // サーバは、カテゴリを消すと中のメモをゴミ箱に入れる。先に消すと、ほかへ移したメモも、移す変更が届く前にゴミ箱に入る
  it("画像を待つメモがある間は、カテゴリの削除も送らない(メモの削除は送る)", async () => {
    let failing = true;
    const sent = server((url) => (failing && url.includes("/images/") ? 500 : 204));
    const images = [memoImage("i")];
    await saveCategory(category("c"));
    await saveImage("i");
    await saveMemo(memo("a", "a", { images, categoryId: "c" }));
    await saveMemo(memo("a", "a", { images, categoryId: "d" }));
    await removeCategory("c");
    await saveMemo(memo("b"));
    await removeMemo("b");

    await expect(sendAll()).rejects.toThrow("images put i (500)");
    expect(sent.requests()).toEqual(["DELETE /api/app/memos/b", "PUT /api/app/images/i/large"]);

    failing = false;
    await sendAll();
    expect(sent.requests().slice(2)).toEqual([
      "PUT /api/app/images/i/large",
      "PUT /api/app/images/i/thumb",
      "PATCH /api/app/memos/a",
      "DELETE /api/app/categories/c",
    ]);
  });

  it.each([
    [401, "UnauthorizedError"],
    [409, "OutdatedError"],
  ])(
    "%i は、残して止まる(後の画像も、送っている間に書いたメモも送らない)",
    async (status, name) => {
      const sent = server(async () => {
        await saveMemo(memo("a"));
        return status;
      });
      await saveImage("i");
      await saveImage("j");

      await expect(sendAll()).rejects.toMatchObject({ name });
      expect(sent.requests()).toEqual(["PUT /api/app/images/i/large"]);
      expect(await getOutbox()).toEqual([
        entry("a", "patch"),
        entry("i", "put", "images"),
        entry("j", "put", "images"),
      ]);
    },
  );
});

describe("送った結果の知らせ(onSendResult)", () => {
  // 次に届く知らせ
  const nextResult = () => new Promise<boolean>((resolve) => onSendResult(resolve));

  it("送り終えたら、失敗しなかったと知らせる。届いたときには、送信待ちから消えている", async () => {
    server();
    await saveMemo(memo("a"));
    const outbox = nextResult().then(async (failed) => ({ failed, left: await getOutbox() }));
    await sendAll();
    expect(await outbox).toEqual({ failed: false, left: [] });
  });

  it.each([
    ["500", () => 500],
    [
      "通信の失敗",
      () => {
        throw new TypeError("Failed to fetch");
      },
    ],
  ])("送れなかったら(%s)、失敗したと知らせる", async (_, answer) => {
    server(answer);
    await saveMemo(memo("a"));
    const result = nextResult();
    await expect(sendAll()).rejects.toThrow();
    expect(await result).toBe(true);
  });

  it.each([401, 409])(
    "利用者の操作を待つ失敗(%i)では知らせない(送り直しても、サインインか更新をするまで送れないため)",
    async (status) => {
      let answer = status;
      server(() => answer);
      await saveMemo(memo("a"));
      const result = nextResult();
      await expect(sendAll()).rejects.toThrow();
      // 知らせていれば、失敗したという知らせが、この後に送れたという知らせより先に届く
      answer = 204;
      await sendAll();
      expect(await result).toBe(false);
    },
  );

  it.each([
    ["送れたら", 204, false],
    ["送れなかったら", 500, true],
  ])(
    "%s、次に送る番を譲る前に知らせる(前の結果が後から届いて、新しい結果を打ち消さないように)",
    async (_, status, failed) => {
      const posted: boolean[] = [];
      vi.stubGlobal(
        "BroadcastChannel",
        class {
          postMessage(data: boolean) {
            posted.push(data);
          }
          close() {}
        },
      );
      server(() => status);
      await saveMemo(memo("a"));
      const sending = sendAll().catch(() => {});
      expect(await withSendLock(async () => [...posted])).toEqual([failed]);
      await sending;
    },
  );
});
