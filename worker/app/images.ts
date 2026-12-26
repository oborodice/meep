import { Hono } from "hono";
import { z } from "zod";
import { IMAGE_KINDS, type ImageType, isImageType, MAX_IMAGE_BYTES } from "#shared/image";
import type { AppEnv } from "../env";
import { imageKey } from "../image-keys";
import { invalidRequest, validate } from "../validate";

// 画像の ID(端末で振った UUID)と、どれを置くか(large・thumb)
const imageParam = z.object({ id: z.uuid(), kind: z.enum(IMAGE_KINDS) });

// 中身の頭の数バイトで、本当にその形式かを確かめる。送られてきた形式(Content-Type)だけを信じると、
// 画像ではないものを画像として置き、そのまま返してしまうため。
// 受け付ける形式(IMAGE_TYPES)ごとに確かめ方を書く(形式を足して確かめ方を書き忘れると、型の確かめで落ちる)
const asciiAt = (bytes: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...bytes.subarray(start, end));
const contentMatches: Record<ImageType, (bytes: Uint8Array) => boolean> = {
  // RIFF・4バイト(大きさ)・WEBP
  "image/webp": (bytes) => asciiAt(bytes, 0, 4) === "RIFF" && asciiAt(bytes, 8, 12) === "WEBP",
};

// 中身を、上限(max バイト)まで読む。超えたら、そこで読むのをやめて undefined を返す(超えた分を読み込まないように)
async function readAtMost(
  body: ReadableStream<Uint8Array> | null,
  max: number,
): Promise<Uint8Array | undefined> {
  if (!body) return new Uint8Array();
  const bytes = new Uint8Array(max);
  let size = 0;
  for await (const chunk of body) {
    if (size + chunk.length > max) return undefined;
    bytes.set(chunk, size);
    size += chunk.length;
  }
  return bytes.subarray(0, size);
}

const app = new Hono<AppEnv>();

// 画像を置く。中身は画像そのもの(形式は Content-Type)。
// 1度置いた画像は書き換えない(ID は端末が振るため、誤って同じ ID で別の中身が来ても、前の画像を守る)。
// 同じ ID で2回目が来たら、置かずに 204 を返す(送り直しても同じ結果になるように。中身は確かめない)
app.put("/:id/:kind", validate("param", imageParam), async (c) => {
  const { id, kind } = c.req.valid("param");
  const key = imageKey(id, kind);
  // 中身をそのまま読むため Hono の検証を通らず、形式の部分(小文字、引数なし)はここで取り出す。
  // HTTP の形式は大文字・小文字を区別せず、引数(charset 等)が付くこともあるため
  const type = c.req.header("content-type")?.split(";")[0].trim().toLowerCase();
  if (!isImageType(type)) return invalidRequest(c, "content-type", "not an accepted image type");

  // 送る側が付けた大きさ(Content-Length)が上限を超えていれば、中身を読まずに断る。
  // 縮めずに送られた大きな写真等を、断るためだけに上限まで読まないように(読む量は、下で読みながら数えて上限で止める)
  const declared = Number(c.req.header("content-length"));
  if (declared > MAX_IMAGE_BYTES[kind])
    return invalidRequest(c, "content-length", `over ${MAX_IMAGE_BYTES[kind]} bytes`);

  // もう置いてあれば、中身を読まずに 204 を返す(送り直しのたびに、使わない中身を読まないように)
  if (await c.env.IMAGES.head(key)) return c.body(null, 204);

  // Content-Length は送る側が付ける値で当てにならず、付けずに流して送ることもできるため、読みながらも数える
  const bytes = await readAtMost(c.req.raw.body, MAX_IMAGE_BYTES[kind]);
  if (!bytes) return invalidRequest(c, "body", `over ${MAX_IMAGE_BYTES[kind]} bytes`);
  if (!contentMatches[type](bytes)) return invalidRequest(c, "body", `not ${type}`);

  await c.env.IMAGES.put(key, bytes, { httpMetadata: { contentType: type } });
  return c.body(null, 204);
});

// 画像を返す。ブラウザには覚えさせない(no-store)。画面は読んだ画像を端末の保存に残すため、
// ブラウザのキャッシュにも残すと、置き場所が2つになる。
// private: 共有のキャッシュ(途中の中継)にも残させない(サインインした端末だけが読めるため)
app.get("/:id/:kind", validate("param", imageParam), async (c) => {
  const { id, kind } = c.req.valid("param");
  const image = await c.env.IMAGES.get(imageKey(id, kind));
  if (!image) return c.notFound();
  return c.body(image.body, 200, {
    "content-type": image.httpMetadata?.contentType ?? "application/octet-stream",
    "cache-control": "private, no-store",
  });
});

export default app;
