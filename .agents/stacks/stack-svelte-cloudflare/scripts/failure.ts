// スクリプトが止まった理由を、人が読む言葉にする口
// 入れた先のプロジェクトに同じものがあっても、スキルだけで動くように、ここにも持つ
export function failureText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// main の失敗の道の終わりで、止まった理由を標準エラーに出す
export function printFailure(error: unknown): void {
  console.error(failureText(error));
}
