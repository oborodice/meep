// 秘密の値(パスフレーズ・外部用の専用トークン)の比べ方

export async function sha256(text: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
}

// 送られてきた値が、秘密の値と同じか。比べる時間から秘密の値を推測されないよう、
// 両方をハッシュにして長さを揃え、一定時間で比べる(timingSafeEqual は Workers の機能)。
// エディタの Svelte の拡張(TypeScript のプラグイン)は、timingSafeEqual を誤りと表示するが、npm run check は通る
export async function sameSecret(given: string, secret: string): Promise<boolean> {
  const [a, b] = await Promise.all([sha256(given), sha256(secret)]);
  return crypto.subtle.timingSafeEqual(a, b);
}
