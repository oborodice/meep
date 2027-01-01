// スクリプトが止まった理由を、人が読む言葉にする口
// 同じ役目のものが、スキルの側にもある(中身は、それぞれが使う分だけ): どちらも、相手なしで動くように
export function failureText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// main の失敗の道の終わりで、止まった理由を標準エラーに出す
export function printFailure(error: unknown): void {
  console.error(failureText(error));
}
