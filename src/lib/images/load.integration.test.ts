import { beforeEach, describe, expect, it } from "vitest";
import { UnauthorizedError } from "#shared/api";
import { getImage, getOutbox } from "#shared/db";
import { silenceErrors } from "#shared/test/console";
import { saveImage } from "#shared/test/images";
import { memoImage } from "#shared/test/memo";
import { failNextWrite, memo, saveMemoSent } from "#shared/test/memos";
import { server } from "#shared/test/server";
import { loadImage } from "./load";

// サーバが返す画像(中身で見分けられるよう、種類を入れる)。Content-Type は Blob の形式から付く
function image(text: string): Response {
  return new Response(new Blob([text], { type: "image/webp" }));
}

// Blob は toEqual では中身を比べないため、中身(text)で確かめる
async function text(blob: Blob | undefined): Promise<string | undefined> {
  return blob?.text();
}

describe("端末の保存にあるとき", () => {
  it("サーバに聞かずに、端末の画像を返す", async () => {
    const sent = server();
    await saveImage("i");

    expect(await text(await loadImage("a", "i", "large"))).toBe("i-large");
    expect(await text(await loadImage("a", "i", "thumb"))).toBe("i-thumb");
    expect(sent.requests()).toEqual([]);
  });
});

describe("端末の保存にないとき", () => {
  // 端末は、メモに付いている画像だけを残すため、読む画像を付けたメモを用意する
  beforeEach(() => saveMemoSent(memo("a", "本文", { images: [memoImage("i")] })));

  it("サーバから読み、端末に残してから返す(送信待ちには積まない)", async () => {
    const sent = server(() => image("from-server"));

    const loaded = await loadImage("a", "i", "thumb");
    expect(await text(loaded)).toBe("from-server");
    expect(loaded?.type).toBe("image/webp");
    expect(sent.requests()).toEqual(["GET /api/app/images/i/thumb"]);

    const stored = await getImage("i", "thumb");
    expect(await text(stored)).toBe("from-server");
    expect(stored?.type).toBe("image/webp");
    expect(await getOutbox()).toEqual([]);
  });

  it("渡したメモに付いていなければ(読んでいる間に外れた)、読めた画像は返すが、端末には残さない", async () => {
    server(() => image("from-server"));
    await saveMemoSent(memo("b"));

    expect(await text(await loadImage("b", "i", "thumb"))).toBe("from-server");
    expect(await getImage("i", "thumb")).toBeUndefined();
  });

  it("サムネイルを読んで残しても、大きい画像は別に読む", async () => {
    const sent = server((url) => image(url.endsWith("/large") ? "large" : "thumb"));
    await loadImage("a", "i", "thumb");

    expect(await text(await loadImage("a", "i", "large"))).toBe("large");
    expect(sent.requests()).toEqual(["GET /api/app/images/i/thumb", "GET /api/app/images/i/large"]);
  });

  it("サーバにもまだない(404)なら undefined。端末には何も残さず、次はまた聞く(後で届くことがあるため)", async () => {
    const sent = server(() => 404);

    expect(await loadImage("a", "i", "thumb")).toBeUndefined();
    expect(await getImage("i", "thumb")).toBeUndefined();
    await loadImage("a", "i", "thumb");
    expect(sent.requests()).toEqual(["GET /api/app/images/i/thumb", "GET /api/app/images/i/thumb"]);
  });

  // どれも、途中の何かがサーバの代わりに返したもの
  it.each([
    ["空の画像", () => image("")],
    ["画像ではないページ", () => new Response(new Blob(["<html>"], { type: "text/html" }))],
    ["受け付けない形式の画像", () => new Response(new Blob(["x"], { type: "image/png" }))],
    ["形式の分からないもの", () => new Response(new Uint8Array([1]))],
  ])("200 で%sが返ってきたら、undefined。端末には何も残さず、次はまた聞く", async (_, answer) => {
    const answers = [answer(), image("from-server")];
    server(() => answers.shift()!);

    expect(await loadImage("a", "i", "thumb")).toBeUndefined();
    expect(await getImage("i", "thumb")).toBeUndefined();
    expect(await text(await loadImage("a", "i", "thumb"))).toBe("from-server");
  });

  it("サーバにもまだないと分かるまでに、端末に書き終えていれば、それを返す", async () => {
    server(async () => {
      await saveImage("i");
      return 404;
    });
    expect(await text(await loadImage("a", "i", "thumb"))).toBe("i-thumb");
  });

  it("端末に残せなくても(容量の不足等)、読めた画像は返し、失敗を記録する", async () => {
    const error = silenceErrors();
    server(() => image("from-server"));
    failNextWrite();

    expect(await text(await loadImage("a", "i", "thumb"))).toBe("from-server");
    expect(error).toHaveBeenCalledOnce();
    expect(await getImage("i", "thumb")).toBeUndefined();
  });
});

describe("読んでいる途中に、同じ画像を頼まれたとき", () => {
  // 開けるまでサーバの応えを待たせる
  function slowServer(answer: () => Response | number) {
    const { promise: opened, resolve: open } = Promise.withResolvers<void>();
    const sent = server(async () => {
      await opened;
      return answer();
    });
    return { sent, open };
  }

  it("サーバには1回だけ頼み、両方に同じ画像を返す", async () => {
    const { sent, open } = slowServer(() => image("from-server"));
    const first = loadImage("a", "i", "large");
    const second = loadImage("a", "i", "large");
    open();

    expect(await text(await first)).toBe("from-server");
    expect(await text(await second)).toBe("from-server");
    expect(sent.requests()).toEqual(["GET /api/app/images/i/large"]);
  });

  it("大きさが違えば、別に読む", async () => {
    const { sent, open } = slowServer(() => image("from-server"));
    const large = loadImage("a", "i", "large");
    const thumb = loadImage("a", "i", "thumb");
    open();
    await Promise.all([large, thumb]);
    expect(sent.requests()).toEqual(["GET /api/app/images/i/large", "GET /api/app/images/i/thumb"]);
  });

  it("失敗したら、両方に同じ失敗を返し、次はまた読みに行く", async () => {
    const { sent, open } = slowServer(() => 500);
    const first = loadImage("a", "i", "thumb");
    const second = loadImage("a", "i", "thumb");
    open();
    await expect(first).rejects.toThrow("Failed to fetch image i/thumb (500)");
    await expect(second).rejects.toThrow("Failed to fetch image i/thumb (500)");

    await expect(loadImage("a", "i", "thumb")).rejects.toThrow();
    expect(sent.requests()).toHaveLength(2);
  });
});

describe("読めないとき", () => {
  it("サインインが要る(401)なら UnauthorizedError", async () => {
    server(() => 401);
    await expect(loadImage("a", "i", "thumb")).rejects.toThrow(UnauthorizedError);
  });

  it("500 なら投げ、端末には何も残さない", async () => {
    server(() => 500);
    await expect(loadImage("a", "i", "thumb")).rejects.toThrow(
      "Failed to fetch image i/thumb (500)",
    );
    expect(await getImage("i", "thumb")).toBeUndefined();
  });

  it("通信の失敗も投げる", async () => {
    server(() => {
      throw new TypeError("Failed to fetch");
    });
    await expect(loadImage("a", "i", "thumb")).rejects.toThrow("Failed to fetch");
  });
});
