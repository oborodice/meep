# Trying out failures

[`rehearse.ts`](SKILL.md#the-scripts) covers deploying and updating. For the rest there are functions, and the examples here to change for each item. Files that you add go in the worktree, and are deleted at the end.

## What a job or a request uses

[`scripts/usage.ts`](scripts/usage.ts) wraps the Worker's D1 and R2 and counts what counts towards Cloudflare's limits. Write a temporary test, `worker/audit-operations.integration.test.ts`:

```ts
import { createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { it } from "vitest";
import { DAY_MS } from "#shared/time";
import { countUsage } from "../.agents/skills/audit-operations/scripts/usage.ts";
import worker from "./index";

it("tries it", async () => {
  const insert = env.DB.prepare(
    "INSERT INTO memos (id, body, created_at, updated_at, trashed_at, seq) VALUES (?1, 'a', 1, 1, 1, ?2)",
  );
  const memos = Array.from({ length: 1000 }, (_, i) => insert.bind(crypto.randomUUID(), i + 1));
  await env.DB.batch(memos);
  await env.DB.exec("UPDATE counters SET value = 1000");

  const jobs = countUsage(env);
  const tomorrow = createScheduledController({ scheduledTime: Date.now() + DAY_MS });
  await worker.scheduled(tomorrow, jobs.env);
  console.log("jobs", jobs.usage);

  const list = countUsage(env);
  const headers = { authorization: `Bearer ${env.API_TOKEN}` };
  await worker.fetch(new Request("https://meep.test/api/v1/memos", { headers }), list.env);
  console.log("list", list.usage);
});
```

Run it with `npx vitest run --project worker worker/audit-operations.integration.test.ts`.

- `queries` counts a batch as one, `statements` each statement in it. Look on Cloudflare's page which of the two a limit means.
- The rows are those that the local D1 reports. `uncounted` lists the statements whose rows it couldn't count.
- Time and memory on this machine say nothing about Cloudflare's. For CPU time, count what grows with the data and list the measurement for a person.
- The names in `r2` are the Worker's calls. Cloudflare's pricing page says which class each one belongs to.

## What is logged

In the same test, put something broken in place of a binding, and read what the test prints:

```ts
const broken = {
  ...env,
  DB: {
    prepare() {
      throw new Error("D1 is down");
    },
  } as unknown as D1Database,
};
const headers = { authorization: `Bearer ${env.API_TOKEN}` };
await worker.fetch(new Request("https://meep.test/api/v1/memos", { headers }), broken);
await worker.scheduled(createScheduledController(), broken).catch((error: unknown) => {
  console.log("thrown by the jobs:", error);
});
```

- Cloudflare records what the Worker prints with `console`, and what it throws. How it shows a thrown error isn't seen here: list that for a person.
- To fail only one step, pass on every other call to the real binding, as `usage.ts` does.
- For a limit, throw the message that Cloudflare documents for it.

## Back to an earlier database

[`scripts/local-d1.ts`](scripts/local-d1.ts) copies the local D1 and puts the copy back, as Time Travel does with the real one: R2 and the devices stay as they are. [`scripts/daily-jobs.ts`](scripts/daily-jobs.ts) runs the daily jobs of a running server, for any day. [Build the app](../audit/running-the-app.md#build-it) first, then write a script in the worktree's root, such as `audit-operations-try.ts`:

```ts
import * as app from "./.agents/skills/audit/scripts/app.ts";
import { runDailyJobs } from "./.agents/skills/audit-operations/scripts/daily-jobs.ts";
import { openD1, restoreD1, saveD1 } from "./.agents/skills/audit-operations/scripts/local-d1.ts";
import { DAY_MS } from "./shared/time.ts";

const PORT = 4473; // a free port of your own
const COPY = "<your folder>/d1-before";

let server = await app.startServer(PORT);
const browser = await app.startBrowser();
const device = await app.newDevice(browser);
const tab = await app.openTab(device, server.url);
await app.signIn(tab);
await app.write(tab, "before");
await tab.waitForTimeout(1000); // until the server has it

await server.stop();
saveD1(COPY);
server = await app.startServer(PORT);
await app.write(tab, "after");
await tab.waitForTimeout(1000);

await server.stop();
restoreD1(COPY);
const d1 = openD1();
console.log("server", d1.prepare("SELECT body, seq FROM memos").all());
d1.close();
server = await app.startServer(PORT);
await tab.reload();
console.log("device", await app.shown(tab));
await runDailyJobs(server.url, Date.now() + 40 * DAY_MS);

await browser.close();
await server.stop();
```

- Stop the server before `openD1`, `saveD1` and `restoreD1`, and close what `openD1` returns before you start it again.
- `openD1` runs any SQL, which also makes a job or a request fail on the built app: rename a table, then name it back.
- After `restoreD1`, keep writing to the server until its `seq` passes the one the devices had: only then does the later harm show (K92), that a device gets new changes again but never those before them.
- For a new database, [build with `--empty`](../audit/running-the-app.md#build-it) while the script waits. That empties the bucket too.
- The day given to `runDailyJobs` moves only the jobs' own clock. An image was still stored today.
- What answers in place of the server when a limit is reached: `answerWith` in the shared [`failures.ts`](../audit/running-the-app.md#drive-it-with-a-script).

## Tables of a rehearsal

The database of a rehearsal is in `<folder>/account/<resourceName>`. To see an update meet a lot of data, deploy the older release, fill its tables with `openD1("<folder>/account/meep")`, and update.

## An old Worker on new tables

`node .claude/skills/audit-sync/scripts/build-release.ts <tag>` applies all of the last commit's migrations to the local D1 and builds the release with its own packages: that is the state between the migrations and the deploy, and after a deploy that failed. Start the server and use the app as above. [An old version](../audit-sync/trying-out.md#an-old-version) goes on from there to the new build.
