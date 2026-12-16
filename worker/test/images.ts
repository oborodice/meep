// サーバーの結合テストで、R2 に画像を置くための補助
import { env } from "cloudflare:workers";
import { IMAGE_KINDS, type ImageKind } from "#shared/image";
import { imageKey } from "../image-keys";

// 画像を R2 に置く(中身は見ないため、何でもよい)。kinds を省くと、大きい画像とサムネイルの両方
export async function upload(id: string, kinds: readonly ImageKind[] = IMAGE_KINDS): Promise<void> {
  for (const kind of kinds) await env.IMAGES.put(imageKey(id, kind), "x");
}
