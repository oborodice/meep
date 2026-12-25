import { DrizzleQueryError } from "drizzle-orm";

// 失敗を、どこの失敗か(what)と理由を添えて、サーバの記録に残す。
// D1 の問い合わせの失敗は、Drizzle のエラーをそのまま渡さず、問い合わせの文と、D1 が答えた理由(cause)だけを残す。
// Drizzle の文言は、問い合わせに渡した値(端末トークンのハッシュ・User-Agent・IP アドレス等)を含むため。
// まとめて送る db.batch の失敗は、Drizzle が包まず、D1 のエラーのまま届く。値も文も含まないため、そのまま残す(理由だけが残る)。
// 理由を別に渡すのは、Cloudflare の記録には、エラーの文言とスタックは残るが、エラーの中の cause は残らないため
export function logFailure(what: string, error: unknown): void {
  if (error instanceof DrizzleQueryError)
    console.error(`${what}: failed query: ${error.query}`, error.cause);
  else console.error(`${what}:`, error);
}
