import { openDB } from "idb";
import { describe, expect, it, vi } from "vitest";
import { MEMO_FIELDS, OutdatedError, UnauthorizedError } from "./api";
import { getImage, getMemo, getOutbox } from "./db";
import { sendAll } from "./send";
import { category, removeCategory, saveCategory } from "./test/categories";
import { entry, memo, remove, save, saveSent } from "./test/memos";
import { saveImage } from "./test/images";
import { memoImage } from "./test/memo";
import { server } from "./test/server";

// 送信待ちは ID の順に読まれるため、どのテストも a・b・c の順に送る。
// 送る順番は決まりではない(別々のメモ同士は、どちらを先に送っても結果が変わらない)が、どこで止まったか・何が先に起きたかを確かめるのに使う

describe("送り終えたもの", () => {
  it("put は、最新の中身を PATCH で送り、送信待ちから消す", async () => {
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
    await save(memo("a", "1回目"));
    await save(latest);

    await sendAll();
    expect(sent.requests()).toEqual(["PATCH /api/app/memos/a"]);
    const { id: _id, ...fields } = latest;
    // 新しいメモのため、全部の項目を変えたとして送る
    expect(sent.bodies()).toEqual([{ ...fields, changed: [...MEMO_FIELDS] }]);
    // ないとサーバーが 400 を返し、送り直しても直らないとして捨てられてしまう
    expect(sent.contentTypes()).toEqual(["application/json"]);
    expect(await getOutbox()).toEqual([]);
  });

  it("delete は、DELETE で送り、送信待ちから消す", async () => {
    const sent = server();
    await save(memo("a"));
    await remove("a");

    await sendAll();
    expect(sent.requests()).toEqual(["DELETE /api/app/memos/a"]);
    expect(await getOutbox()).toEqual([]);
  });

  it("送信待ちが何件あっても、全部送る(順番は問わない)", async () => {
    const sent = server();
    await save(memo("a"));
    await save(memo("b"));
    await save(memo("c"));
    await remove("b");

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
  it("put は、最新の中身をカテゴリの API に PUT で送り、送信待ちから消す", async () => {
    const sent = server();
    await saveCategory(category("c", "1回目", { position: 2, createdAt: 10, updatedAt: 20 }));

    await sendAll();
    expect(sent.requests()).toEqual(["PUT /api/app/categories/c"]);
    expect(sent.bodies()).toEqual([{ name: "1回目", position: 2, createdAt: 10, updatedAt: 20 }]);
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

describe("同時に送る", () => {
  it("2か所から同時に送っても、重ならず、後の方は先の方が終わってから送る(同じものを2度送らない)", async () => {
    let sending = 0;
    let most = 0;
    const sent = server(async () => {
      most = Math.max(most, ++sending);
      await new Promise((resolve) => setTimeout(resolve, 10));
      sending--;
      return 204;
    });
    await save(memo("a"));
    await save(memo("b"));

    await Promise.all([sendAll(), sendAll()]);
    expect(most).toBe(1);
    expect(sent.requests()).toEqual(["PATCH /api/app/memos/a", "PATCH /api/app/memos/b"]);
  });

  // 後の方がやめてしまうと、先の方が送信待ちを読んだ後に積まれた変更を、ほかのタブからは誰も送らない
  it("後の方は、やめずに待ち、先の方が送っている間に積まれた変更を送る", async () => {
    const sent = server(async (url) => {
      if (url.endsWith("/a")) await save(memo("c"));
      return 204;
    });
    await save(memo("a"));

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
    await save(memo("a"));

    const results = await Promise.allSettled([sendAll(), sendAll()]);
    expect(results.map(({ status }) => status)).toEqual(["rejected", "fulfilled"]);
    expect(sent.requests()).toEqual(["PATCH /api/app/memos/a", "PATCH /api/app/memos/a"]);
    expect(await getOutbox()).toEqual([]);
  });
});

describe("サーバーに置かれていない画像", () => {
  // メモの応答で、置かれていない画像を返すサーバー(1回目だけ。送り直した後は置かれている)
  function serverMissing(ids: string[]) {
    let answered = false;
    return server((url) => {
      if (!url.includes("/memos/") || answered) return 204;
      answered = true;
      return Response.json({ missingImages: ids });
    });
  }

  // 前に送った画像が、メモが届く前に、サーバーの掃除で消えていたとき
  it("メモの応答で返った画像を積み直し、同じ送信の中で送り直す", async () => {
    const sent = serverMissing(["x"]);
    await saveImage("x");
    await save(memo("a", "a", { images: [memoImage("x")] }));

    await sendAll();
    expect(sent.requests()).toEqual([
      "PUT /api/app/images/x/large",
      "PUT /api/app/images/x/thumb",
      "PATCH /api/app/memos/a",
      "PUT /api/app/images/x/large",
      "PUT /api/app/images/x/thumb",
    ]);
    expect(await getOutbox()).toEqual([]);
  });

  it("端末に残っていない画像は、積み直さず、送り終える", async () => {
    const sent = serverMissing(["absent"]);
    await save(memo("a", "a", { images: [memoImage("absent")] }));

    await sendAll();
    expect(sent.requests()).toEqual(["PATCH /api/app/memos/a"]);
    expect(await getOutbox()).toEqual([]);
  });
});

describe("変えた項目", () => {
  it("送り終えたメモを直すと、変えた項目の名前を添えて送る(中身は全部の項目)", async () => {
    const sent = server();
    await saveSent(memo("a", "前"));
    const trashed = memo("a", "前", { trashedAt: 5 });
    await save(trashed);

    await sendAll();
    const { id: _id, ...fields } = trashed;
    expect(sent.bodies()).toEqual([{ ...fields, changed: ["trashedAt"] }]);
  });

  // 変えた項目を覚える前の版で積んだ送信待ち
  it("変えた項目の名前のない送信待ちは、全部の項目を変えたとして送る", async () => {
    const sent = server();
    await saveSent(memo("a", "前"));
    await save(memo("a", "直した"));
    await dropChanged("a");

    await sendAll();
    expect(sent.bodies()).toMatchObject([{ body: "直した", changed: MEMO_FIELDS }]);
  });

  it("変えた項目の名前のない送信待ちに、続けて直しても、全部の項目のまま", async () => {
    await saveSent(memo("a", "前"));
    await save(memo("a", "直した"));
    await dropChanged("a");
    await save(memo("a", "直した", { trashedAt: 5 }));

    expect((await getOutbox())[0]?.changed).toEqual(MEMO_FIELDS);
  });
});

// 送信待ちから、変えた項目の名前を外す(前の版で積んだ送信待ちを作る)
async function dropChanged(id: string): Promise<void> {
  const database = await openDB("meep");
  const { changed: _changed, ...rest } = await database.get("outbox", id);
  await database.put("outbox", rest);
  database.close();
}

describe("送れなかったもの", () => {
  it.each([400, 404])(
    "%d は、送り直しても直らないため、記録して捨て、後ろを続けて送る",
    async (status) => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      const sent = server((url) => (url.endsWith("/a") ? status : 204));
      await save(memo("a"));
      await save(memo("b"));

      await sendAll();
      expect(sent.requests()).toEqual(["PATCH /api/app/memos/a", "PATCH /api/app/memos/b"]);
      expect(error).toHaveBeenCalledWith(`Dropped outbox entry: memos put a (${status})`);
      expect(await getOutbox()).toEqual([]);
    },
  );

  it.each([
    ["401 は、サインインすれば", 401, UnauthorizedError],
    ["409(画面が古い)は、新しい版にすれば", 409, OutdatedError],
  ])("%s送れるため、残して止まる(後ろも送らない)", async (_, status, ErrorClass) => {
    const sent = server(() => status);
    await save(memo("a"));
    await save(memo("b"));

    await expect(sendAll()).rejects.toThrow(ErrorClass);
    expect(sent.requests()).toEqual(["PATCH /api/app/memos/a"]);
    expect(await getOutbox()).toEqual([entry("a", "put"), entry("b", "put")]);
  });

  it("500 は、送り直せば直るかもしれないため、残して止まる(後ろも送らない)", async () => {
    const sent = server(() => 500);
    await save(memo("a"));
    await save(memo("b"));

    await expect(sendAll()).rejects.toThrow("Failed to send outbox entry: memos put a (500)");
    expect(sent.requests()).toEqual(["PATCH /api/app/memos/a"]);
    expect(await getOutbox()).toEqual([entry("a", "put"), entry("b", "put")]);
  });

  it("通信の失敗も、残して止まる", async () => {
    server(() => {
      throw new TypeError("Failed to fetch");
    });
    await save(memo("a"));

    await expect(sendAll()).rejects.toThrow("Failed to fetch");
    expect(await getOutbox()).toEqual([entry("a", "put")]);
  });
});

describe("送っている間の変化", () => {
  it("送っている間に同じメモが編集されたら、送り終えても送信待ちを消さない(次に送る)", async () => {
    server(async () => {
      await save(memo("a", "送っている間の編集"));
      return 204;
    });
    await save(memo("a", "送ったもの"));

    await sendAll();
    expect(await getOutbox()).toEqual([entry("a", "put")]);
    expect(await getMemo("a")).toEqual(memo("a", "送っている間の編集"));
  });

  it("送信待ちを読んだ後にメモが消されていたら、送らずに次へ進む(削除の送信待ちは残り、次に送る)", async () => {
    const sent = server(async (url) => {
      if (url.endsWith("/a")) await remove("b");
      return 204;
    });
    await save(memo("a"));
    await save(memo("b"));
    await save(memo("c"));

    await sendAll();
    expect(sent.requests()).toEqual(["PATCH /api/app/memos/a", "PATCH /api/app/memos/c"]);
    expect(await getOutbox()).toEqual([entry("b", "delete")]);
  });

  it("送信待ちを読んだ後にカテゴリが消されていたら、送らずに次へ進む(削除の送信待ちは残り、次に送る)", async () => {
    const sent = server(async (url) => {
      if (url.endsWith("/a")) await removeCategory("b");
      return 204;
    });
    await save(memo("a"));
    await saveCategory(category("b"));
    await save(memo("c"));

    await sendAll();
    expect(sent.requests()).toEqual(["PATCH /api/app/memos/a", "PATCH /api/app/memos/c"]);
    expect(await getOutbox()).toEqual([entry("b", "delete", "categories")]);
  });
  it("送信待ちを読んだ後に画像が外されていたら、送らずに次へ進む(外したときに、送信待ちからも外れている)", async () => {
    const sent = server(async (url) => {
      if (url.endsWith("/x/large")) await save(memo("a", "a", { images: [memoImage("x")] }));
      return 204;
    });
    await saveImage("x");
    await saveImage("y");
    await save(memo("a", "a", { images: [memoImage("x"), memoImage("y")] }));

    await sendAll();
    expect(sent.requests()).toEqual([
      "PUT /api/app/images/x/large",
      "PUT /api/app/images/x/thumb",
      "PATCH /api/app/memos/a",
    ]);
    // 外した画像の送信待ちはない。メモは送っている間に直したため、次にもう一度送る
    expect(await getOutbox()).toEqual([entry("a", "put")]);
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
    vi.spyOn(console, "error").mockImplementation(() => {});
    server(() => status);
    await saveImage("i");

    await sendAll();
    expect(await getOutbox()).toEqual([]);
    expect(await (await getImage("i", "large"))?.text()).toBe("i-large");
    expect(await (await getImage("i", "thumb"))?.text()).toBe("i-thumb");
  });

  it("画像は、ID の順に関わらず、メモ・カテゴリより先に送る", async () => {
    const sent = server();
    // 送信待ちは ID の順に読まれるため、画像の ID を後ろにする
    await save(memo("a"));
    await saveCategory(category("b"));
    await saveImage("z");

    await sendAll();
    expect(sent.requests()).toEqual([
      "PUT /api/app/images/z/large",
      "PUT /api/app/images/z/thumb",
      "PATCH /api/app/memos/a",
      "PUT /api/app/categories/b",
    ]);
  });

  it("大きい画像が 400 なら、サムネイルは送らずに記録して捨て、後ろを続けて送る", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const sent = server((url) => (url.endsWith("/i/large") ? 400 : 204));
    await saveImage("i");
    await save(memo("a"));

    await sendAll();
    expect(sent.requests()).toEqual(["PUT /api/app/images/i/large", "PATCH /api/app/memos/a"]);
    expect(error).toHaveBeenCalledWith("Dropped outbox entry: images put i (400)");
    expect(await getOutbox()).toEqual([]);
  });

  it("サムネイルが 500 なら、残して止まる(メモも送らない)。送り直すと、大きい画像から送り直す", async () => {
    let failing = true;
    const sent = server((url) => (failing && url.endsWith("/i/thumb") ? 500 : 204));
    await saveImage("i");
    await save(memo("a"));

    await expect(sendAll()).rejects.toThrow("Failed to send outbox entry: images put i (500)");
    expect(sent.requests()).toEqual(["PUT /api/app/images/i/large", "PUT /api/app/images/i/thumb"]);
    expect(await getOutbox()).toEqual([entry("a", "put"), entry("i", "put", "images")]);

    failing = false;
    await sendAll();
    expect(sent.requests().slice(2)).toEqual([
      "PUT /api/app/images/i/large",
      "PUT /api/app/images/i/thumb",
      "PATCH /api/app/memos/a",
    ]);
    expect(await getOutbox()).toEqual([]);
  });

  it.each([
    [401, UnauthorizedError],
    [409, OutdatedError],
  ])("%i は、残して止まる", async (status, ErrorClass) => {
    const sent = server(() => status);
    await saveImage("i");

    await expect(sendAll()).rejects.toThrow(ErrorClass);
    expect(sent.requests()).toEqual(["PUT /api/app/images/i/large"]);
    expect(await getOutbox()).toEqual([entry("i", "put", "images")]);
  });
});
