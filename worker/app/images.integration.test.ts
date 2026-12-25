import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { MAX_IMAGE_BYTES } from "#shared/image";
import { callApi, signIn, newId } from "../test/api";
import { currentBuild } from "../test/build";
import { expectInvalid } from "../test/responses";
import { signInCookie } from "../test/sign-in";

beforeAll(signIn);

// 送る中身。ArrayBuffer の上のものに限る(SharedArrayBuffer の上のものは、fetch の本文として型が通らないことがある)
type Bytes = Uint8Array<ArrayBuffer>;

// 頭だけ本物の形にした中身(サーバは画像として読まず、頭の数バイトで形式を見るだけのため)。
// 長さを決めると、残りを fill で埋める
function webp(length = 32, fill = 0): Bytes {
  const bytes = new Uint8Array(length).fill(fill);
  bytes.set(new TextEncoder().encode("RIFF"), 0);
  bytes.set(new TextEncoder().encode("WEBP"), 8);
  return bytes;
}

function jpeg(length = 32): Bytes {
  const bytes = new Uint8Array(length);
  bytes.set([0xff, 0xd8, 0xff], 0);
  return bytes;
}

// 頭が RIFF で、その後が WAVE(WebP と同じ RIFF の形の、別の中身)
function wav(): Bytes {
  const bytes = webp();
  bytes.set(new TextEncoder().encode("WAVE"), 8);
  return bytes;
}

// 8バイト目からは WEBP でも、頭が RIFF ではない中身
function notRiff(): Bytes {
  const bytes = webp();
  bytes.set(new TextEncoder().encode("JUNK"), 0);
  return bytes;
}

function putImage(path: string, bytes: Bytes, type: string = "image/webp"): Promise<Response> {
  return callApi(`/images/${path}`, {
    method: "PUT",
    body: bytes,
    headers: { "content-type": type },
  });
}

function getImage(path: string): Promise<Response> {
  return callApi(`/images/${path}`);
}

async function bytesOf(res: Response): Promise<Uint8Array> {
  return new Uint8Array(await res.arrayBuffer());
}

describe("置く(PUT)と返す(GET)", () => {
  it.each([
    ["large", webp(40, 1)],
    ["thumb", webp(40, 2)],
  ] as const)("%s を置き、同じ中身と形式(WebP)で返す", async (kind, bytes) => {
    const id = newId();
    expect((await putImage(`${id}/${kind}`, bytes)).status).toBe(204);

    const res = await getImage(`${id}/${kind}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/webp");
    expect(await bytesOf(res)).toEqual(bytes);
  });

  it("大きい画像とサムネイルは、同じ ID でも別々に置く", async () => {
    const id = newId();
    const [large, thumb] = [webp(40, 1), webp(40, 2)];
    await putImage(`${id}/large`, large);
    await putImage(`${id}/thumb`, thumb);
    expect(await bytesOf(await getImage(`${id}/large`))).toEqual(large);
    expect(await bytesOf(await getImage(`${id}/thumb`))).toEqual(thumb);
  });

  it("1度置いた画像は書き換えない。同じ ID で2回目が来ても 204 を返し、前の中身のまま", async () => {
    const id = newId();
    const first = webp(32, 1);
    await putImage(`${id}/large`, first);
    expect((await putImage(`${id}/large`, webp(32, 2))).status).toBe(204);
    expect(await bytesOf(await getImage(`${id}/large`))).toEqual(first);
  });

  it("置いてある画像の送り直しは、中身を読まずに 204(上限を超える中身でも、読まないため 400 にならない)", async () => {
    const id = newId();
    const first = webp(32, 1);
    await putImage(`${id}/thumb`, first);
    // 大きさを付けずに流して、上限を1バイト超える中身を送る(読んでから確かめると、上限を超えて 400 になる)
    const bytes = webp(MAX_IMAGE_BYTES.thumb + 1);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    });
    const res = await callApi(`/images/${id}/thumb`, {
      method: "PUT",
      body,
      headers: { "content-type": "image/webp" },
    });
    expect(res.status).toBe(204);
    expect(await bytesOf(await getImage(`${id}/thumb`))).toEqual(first);
  });

  it("返すときは、ブラウザにも共有のキャッシュにも覚えさせない(端末の保存に残すため)", async () => {
    const id = newId();
    await putImage(`${id}/thumb`, webp());
    const res = await getImage(`${id}/thumb`);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("置いていない画像は 404(知らない URL と同じ形)", async () => {
    const id = newId();
    const res = await getImage(`${id}/large`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Not Found" });
    // サムネイルだけ置いても、大きい画像はない
    await putImage(`${id}/thumb`, webp());
    expect((await getImage(`${id}/large`)).status).toBe(404);
  });
});

describe("受け付ける値", () => {
  it.each(["large", "thumb"] as const)(
    "%s は、上限ちょうどの大きさまで受け付け、1バイトでも超えたら 400",
    async (kind) => {
      const max = MAX_IMAGE_BYTES[kind];
      expect((await putImage(`${newId()}/${kind}`, webp(max))).status).toBe(204);
      const id = newId();
      await expectInvalid(await putImage(`${id}/${kind}`, webp(max + 1)));
      expect((await getImage(`${id}/${kind}`)).status).toBe(404);
    },
  );

  it("送る側が付けた大きさ(Content-Length)が上限を超えていれば、中身が上限に収まっていても 400(中身を読む前に断り、その値は記録に残さない)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const id = newId();
    const res = await callApi(`/images/${id}/thumb`, {
      method: "PUT",
      body: webp(),
      headers: {
        "content-type": "image/webp",
        "content-length": String(MAX_IMAGE_BYTES.thumb + 1),
      },
    });
    await expectInvalid(res);
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).toContain("content-length");
    expect(logged).toContain(`over ${MAX_IMAGE_BYTES.thumb} bytes`);
    expect(logged).not.toContain(String(MAX_IMAGE_BYTES.thumb + 1));
    expect((await getImage(`${id}/thumb`)).status).toBe(404);
  });

  it("大きさを付けずに(少しずつ流して)送られても、読んだ中身が上限を1バイトでも超えたら 400", async () => {
    const id = newId();
    const bytes = webp(MAX_IMAGE_BYTES.thumb + 1);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    });
    const res = await callApi(`/images/${id}/thumb`, {
      method: "PUT",
      body,
      headers: { "content-type": "image/webp" },
    });
    await expectInvalid(res);
    expect((await getImage(`${id}/thumb`)).status).toBe(404);
  });

  it("大きさを付けずに、何回かに分けて流して送られても、上限ちょうどまでは受け付け、つないだ中身を置く", async () => {
    const id = newId();
    const bytes = webp(MAX_IMAGE_BYTES.thumb, 7);
    const third = Math.floor(bytes.length / 3);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, third));
        controller.enqueue(bytes.slice(third, third * 2));
        controller.enqueue(bytes.slice(third * 2));
        controller.close();
      },
    });
    const res = await callApi(`/images/${id}/thumb`, {
      method: "PUT",
      body,
      headers: { "content-type": "image/webp" },
    });
    expect(res.status).toBe(204);
    expect(await bytesOf(await getImage(`${id}/thumb`))).toEqual(bytes);
  });

  it("大きさを付けずに、終わりなく流して送られても、上限を超えた所で読むのをやめて 400", async () => {
    const id = newId();
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(webp(64 * 1024));
      },
      cancel() {
        cancelled = true;
      },
    });
    const res = await callApi(`/images/${id}/thumb`, {
      method: "PUT",
      body,
      headers: { "content-type": "image/webp" },
    });
    await expectInvalid(res);
    expect(cancelled).toBe(true);
    expect((await getImage(`${id}/thumb`)).status).toBe(404);
  });

  it("空の中身は 400", async () => {
    await expectInvalid(await putImage(`${newId()}/large`, new Uint8Array()));
  });

  it.each(["image/jpeg", "image/png", "image/gif", "application/octet-stream", "text/html"])(
    "WebP 以外の形式(%s)は 400",
    async (type) => {
      const id = newId();
      await expectInvalid(await putImage(`${id}/large`, webp(), type));
      expect((await getImage(`${id}/large`)).status).toBe(404);
    },
  );

  it.each(["Image/WebP", "image/webp; charset=binary", "image/webp ; q=1"])(
    "形式の書き方が違っても(%s)、WebP なら置き、返すときは image/webp",
    async (type) => {
      const id = newId();
      const bytes = webp(40, 3);
      expect((await putImage(`${id}/large`, bytes, type)).status).toBe(204);

      const res = await getImage(`${id}/large`);
      expect(res.headers.get("content-type")).toBe("image/webp");
      expect(await bytesOf(res)).toEqual(bytes);
    },
  );

  it.each(["image/webpx", "image/webp, image/png", "x-image/webp"])(
    "WebP の名前を含んでも、WebP ではない形式(%s)は 400",
    async (type) => {
      const id = newId();
      await expectInvalid(await putImage(`${id}/large`, webp(), type));
      expect((await getImage(`${id}/large`)).status).toBe(404);
    },
  );

  it("断った形式は、記録に残さない(送られてきた値のため)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expectInvalid(await putImage(`${newId()}/large`, webp(), "text/secret-type"));
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).toContain("content-type");
    expect(logged).toContain("not an accepted image type");
    expect(logged).not.toContain("secret-type");
  });

  it("Content-Type が付いていなければ 400", async () => {
    // callApi は Content-Type を付けるため、サインインした端末として直に送る
    const id = newId();
    const res = await exports.default.fetch(`https://meep.test/api/app/images/${id}/large`, {
      method: "PUT",
      body: webp(),
      headers: { cookie: await signInCookie(), ...currentBuild },
    });
    await expectInvalid(res);
    expect((await getImage(`${id}/large`)).status).toBe(404);
  });

  it.each([
    ["WebP と言って JPEG の中身", "image/webp", jpeg()],
    [
      "WebP と言って画像ではない中身",
      "image/webp",
      new Uint8Array(new TextEncoder().encode("<html>not an image</html>")),
    ],
    ["WebP と言って、頭は RIFF でも WebP ではない中身(WAV の音声)", "image/webp", wav()],
    ["WebP と言って、WEBP の印はあっても頭が RIFF ではない中身", "image/webp", notRiff()],
  ] as const)("中身が形式と違うもの(%s)は 400", async (_, type, bytes) => {
    const id = newId();
    await expectInvalid(await putImage(`${id}/large`, bytes, type));
    expect((await getImage(`${id}/large`)).status).toBe(404);
  });

  it.each([
    ["UUID ではない ID", "not-a-uuid/large"],
    ["large・thumb 以外", `${crypto.randomUUID()}/original`],
  ])("%s は、置くのも返すのも 400", async (_, path) => {
    await expectInvalid(await putImage(path, webp()));
    await expectInvalid(await getImage(path));
  });
});

it("サインインしていない端末から送られたものは、置かない", async () => {
  const id = newId();
  await exports.default.fetch(`https://meep.test/api/app/images/${id}/large`, {
    method: "PUT",
    body: webp(),
    headers: { "content-type": "image/webp", ...currentBuild },
  });
  expect((await getImage(`${id}/large`)).status).toBe(404);
});

it("サインインしていない端末は、置くのも返すのも 401", async () => {
  const id = newId();
  await putImage(`${id}/large`, webp());
  const url = `https://meep.test/api/app/images/${id}/large`;
  const put = await exports.default.fetch(url, {
    method: "PUT",
    body: webp(),
    headers: { "content-type": "image/webp", ...currentBuild },
  });
  expect(put.status).toBe(401);
  expect((await exports.default.fetch(url, { headers: currentBuild })).status).toBe(401);
});
