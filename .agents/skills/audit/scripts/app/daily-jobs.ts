// 動いている手元のサーバ(.agents/project/audit/running-the-app.md の startServer)で、毎日の定期処理を1回動かす
const PATH = "/cdn-cgi/local/scheduled";

// time は、定期処理が動くはずだった時刻(ミリ秒)。先の時刻にすると、日数がたったことになる。
// 定期処理が投げれば、投げる(理由は応答に入らず、サーバが出す記録にある)
export async function runDailyJobs(serverUrl: string, time = Date.now()): Promise<void> {
  const response = await fetch(`${serverUrl}${PATH}?time=${time}`);
  const text = await response.text();
  // 道のりが違えば、画面の index.html が 200 で返る。動いたと取り違えないように、番号ではなく答えの中身を見る
  if (text !== "ok") {
    throw new Error(`The daily jobs failed: ${response.status} ${text.slice(0, 100)}`);
  }
}
