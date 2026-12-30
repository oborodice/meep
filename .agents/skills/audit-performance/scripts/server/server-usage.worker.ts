// リクエストと定期処理が、D1 と R2 をどれだけ使うかを数える。Cloudflare の数え方と同じく、D1 が答えに付ける行の数を使うため、
// workerd の中で動かす。server-usage.ts が、worker/ の一時的なテストから読み込んで動かし、出した行を読む
import { createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { it } from "vitest";
import { DAY_MS } from "#shared/time";
import worker from "../../../../../worker/index";
import { currentBuild } from "../../../../../worker/test/build";
import { signInCookie } from "../../../../../worker/test/sign-in";
import { countUsage } from "../../../audit/scripts/usage.ts";
import { dataOf, DAYS_TO_FIRST_EXPIRY, FEW, lastSeq, MANY, statementsFor } from "../large-data.ts";
import {
  initOf,
  measuredRequests,
  putImages,
  RESULT,
  type Api,
  type Counted,
  type Sent,
} from "./requests.ts";

it("数える", async () => {
  const counted: Counted[] = [];
  for (const [n, memos] of [FEW, MANY].entries()) {
    const now = Date.now();
    const data = dataOf(memos, now);
    for (const [sql, value] of statementsFor(data)) {
      const statement = env.DB.prepare(sql);
      await (value === undefined ? statement : statement.bind(value)).run();
    }
    const headers = {
      app: { ...currentBuild, cookie: await signInCookie() },
      v1: { authorization: `Bearer ${env.API_TOKEN}` },
    };
    const add = (name: string, { usage }: ReturnType<typeof countUsage>, bytes: number) =>
      counted.push({ name, memos, bytes, ...usage });

    const send = async (sent: Sent, api: Api, to = env) =>
      worker.fetch(new Request(`https://meep.test${sent.path}`, initOf(sent, headers[api])), to);
    for (const { name, api, request } of measuredRequests(lastSeq(data), env.PASSPHRASE)) {
      const used = countUsage(env);
      const response = await send(request(n), api, used.env);
      if (!response.ok) throw new Error(`${name}: ${response.status} ${await response.text()}`);
      add(name, used, (await response.arrayBuffer()).byteLength);
    }
    await putImages(data.memos, (sent) => send(sent, "app"));
    const jobs = countUsage(env);
    const scheduledTime = now + DAYS_TO_FIRST_EXPIRY * DAY_MS;
    await worker.scheduled(createScheduledController({ scheduledTime }), jobs.env);
    add("the daily jobs", jobs, 0);
  }
  console.log(RESULT + JSON.stringify(counted));
});
