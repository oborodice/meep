// 動いているサーバに、画面・外部用の API のリクエストを順に送り、毎日の定期処理を動かすもの
import { DAY_MS } from "#shared/time";
import { API_TOKEN, PASSPHRASE } from "../../audit/scripts/app.ts";
import { signedInHeaders } from "../../audit/scripts/signed-in-headers.ts";
import { DAYS_TO_FIRST_EXPIRY, lastSeq, type Data } from "./large-data.ts";
import { initOf, measuredRequests, putImages, type Api, type Sent } from "./requests.ts";

// n は何回目か(0から)。before は、初めの1回の前にすること
interface Job {
  name: string;
  run: (n: number) => Promise<unknown>;
  before?: () => Promise<unknown>;
}

// time は、定期処理が動くはずだった時刻(ミリ秒)。
// 同じ役目のものが、スキル(audit の daily-jobs.ts)の側にもある: どちらも、相手なしで動くように
async function runDailyJobs(url: string, time: number): Promise<void> {
  const text = await (await fetch(`${url}/cdn-cgi/local/scheduled?time=${time}`)).text();
  // 道のりが違えば、画面の index.html が 200 で返る
  if (text !== "ok") throw new Error(`The daily jobs failed: ${text.slice(0, 100)}`);
}

export async function requests(url: string, data: Data): Promise<Job[]> {
  const now = Date.now();
  const headers = {
    app: await signedInHeaders(url),
    v1: { authorization: `Bearer ${API_TOKEN}` },
  };
  const send = (sent: Sent, api: Api) => fetch(`${url}${sent.path}`, initOf(sent, headers[api]));
  return [
    ...measuredRequests(lastSeq(data), PASSPHRASE).map(({ name, api, request }) => ({
      name,
      run: async (n: number) => {
        const response = await send(request(n), api);
        const text = await response.text();
        if (!response.ok) throw new Error(`${name}: ${response.status} ${text}`);
      },
    })),
    {
      name: "the daily jobs",
      before: () => putImages(data.memos, (sent) => send(sent, "app")),
      // 1日ずつ進め、毎回、1日分のメモの期限が来るようにする
      run: (n) => runDailyJobs(url, now + (DAYS_TO_FIRST_EXPIRY + n) * DAY_MS),
    },
  ];
}
