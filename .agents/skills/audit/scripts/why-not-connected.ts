// fetch が投げたエラーから、つながらなかった理由を取り出す
import { failureText } from "../../working-rules/scripts/failure.ts";

// fetch は「fetch failed」とだけ言い、理由は cause に入れる。プロキシに断られたときは、その cause も
// 「Request was cancelled.」とだけ言い、理由はもう1つ奥にある
export function whyNotConnected(error: unknown): string {
  if (error instanceof Error && error.cause) return whyNotConnected(error.cause);
  // どのアドレスにもつながらないとき(AggregateError)は、言葉がなく、code だけがある
  return failureText(error) || String((error as NodeJS.ErrnoException).code);
}
