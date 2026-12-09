import { Hono } from "hono";
import { z } from "zod";
import { IMAGE_KINDS, isImageType, MAX_IMAGE_BYTES, type ImageKind } from "#shared/image";
import { requireDevice } from "./auth";
import type { AppEnv } from "./env";
import { invalidRequest, validate } from "./validate";

// 画像の ID(端末で振った UUID)と、どれを置くか(large・thumb)
const imageParam = z.object({ id: z.uuid(), kind: z.enum(IMAGE_KINDS) });

// R2 の中の置き場所。画像ごとに images/{ID}/ の下に、大きい画像とサムネイルを置く
export const IMAGE_PREFIX = "images/";

export function imageKey(id: string, kind: ImageKind): string {
  return `${IMAGE_PREFIX}${id}/${kind}`;
}

// 置き場所から、画像の ID を取り出す
export function imageIdOf(key: string): string {
  return key.slice(IMAGE_PREFIX.length).split("/")[0];
}

// 中身の頭の数バイトで、本当に WebP かを確かめる(RIFF・4バイト・WEBP)。送られてきた形式(Content-Type)だけを信じると、
// 画像ではないものを画像として置き、そのまま返してしまうため
function isWebp(bytes: Uint8Array): boolean {
  const text = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));
  return text(0, 4) === "RIFF" && text(8, 12) === "WEBP";
}

const app = new Hono<AppEnv>();

// 画像は、ログインした端末からだけ置ける・読める
app.use(requireDevice);

// 画像を置く。中身は画像そのもの(形式は Content-Type)。
// 1度置いた画像は書き換えない(ID は端末が振るため、誤って同じ ID で別の中身が来ても、前の画像を守る)。
// 同じ ID で2回目が来たら、置かずに 204 を返す(送り直しても同じ結果になるように)
app.put("/:id/:kind", validate("param", imageParam), async (c) => {
  const { id, kind } = c.req.valid("param");
  const type = c.req.header("content-type");
  if (!isImageType(type)) return invalidRequest(c, "content-type", type);

  // 送る側が付けた大きさ(Content-Length)が上限を超えていれば、中身を読まずに断る。
  // 縮めずに送られた大きな写真等を、断るためだけに全部読み込まないように(Worker が使えるメモリには上限がある)
  const declared = Number(c.req.header("content-length"));
  if (declared > MAX_IMAGE_BYTES[kind]) return invalidRequest(c, "content-length", declared);

  // Content-Length は送る側が付ける値で当てにならないため、読み込んだ後にも確かめる
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  if (bytes.length > MAX_IMAGE_BYTES[kind]) {
    return invalidRequest(c, "body", `${bytes.length} bytes`);
  }
  if (!isWebp(bytes)) return invalidRequest(c, "body", `not ${type}`);

  if (await c.env.IMAGES.head(imageKey(id, kind))) return c.body(null, 204);
  await c.env.IMAGES.put(imageKey(id, kind), bytes, { httpMetadata: { contentType: type } });
  return c.body(null, 204);
});

// 画像を返す。ブラウザには覚えさせない(no-store)。画面は読んだ画像を端末の保存に残すため、
// ブラウザのキャッシュにも残すと、置き場所が2つになる。
// private: 共有のキャッシュ(途中の中継)にも残させない(ログインした端末だけが読めるため)
app.get("/:id/:kind", validate("param", imageParam), async (c) => {
  const { id, kind } = c.req.valid("param");
  const image = await c.env.IMAGES.get(imageKey(id, kind));
  if (!image) return c.json({ error: "Not Found" }, 404);
  return c.body(image.body, 200, {
    "content-type": image.httpMetadata?.contentType ?? "application/octet-stream",
    "cache-control": "private, no-store",
    // 返した形式どおりに扱わせ、ブラウザに中身から形式を推し量らせない
    "x-content-type-options": "nosniff",
  });
});

export default app;
