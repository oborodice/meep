# Trying out failures: Meep

What holds here beyond [Trying out failures](../../skills/audit-operations/trying-out.md), by its headings.

## What is logged

In the [temporary test](../audit/running-the-app.md#what-a-job-or-a-request-uses):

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

[`recorded.ts`](scripts/recorded.ts) runs the built Worker on the local data and returns what Cloudflare hands to a tail Worker. `startRecorded()` returns `fetch(path)` and `runDailyJobs()`, then `records()` for what came of them, and `stop()`. Once the app is [built](../audit/running-the-app.md#build-it) and its server stopped:

```ts
import { startRecorded } from "./.agents/project/audit-operations/scripts/recorded.ts";
import { openD1 } from "./.agents/skills/audit/scripts/app/local-d1.ts";

const d1 = openD1();
d1.exec("ALTER TABLE memos RENAME TO gone"); // name it back at the end
d1.close();
const recorded = await startRecorded();
await recorded.fetch("/api/v1/memos");
await recorded.runDailyJobs();
console.log(JSON.stringify(await recorded.records(), null, 2));
await recorded.stop();
```

## Back to an earlier database

[`daily-jobs.ts`](../../skills/audit/scripts/app/daily-jobs.ts) runs the daily jobs of a running server, for any day. Once the app is [built](../audit/running-the-app.md#build-it):

```ts
import * as app from "./.agents/skills/audit/scripts/app/app.ts";
import { runDailyJobs } from "./.agents/skills/audit/scripts/app/daily-jobs.ts";
import { openD1, restoreD1, saveD1 } from "./.agents/skills/audit/scripts/app/local-d1.ts";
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
await tab.locator(app.CARD).first().waitFor(); // until then, nothing is shown
console.log("device", await app.shown(tab));
await runDailyJobs(server.url, Date.now() + 40 * DAY_MS);

await browser.close();
await server.stop();
```

- The number of the server's last change is its `seq`.
- How to make only the local D1 anew is under [Build it](../audit/running-the-app.md#build-it).
- The day given to `runDailyJobs` moves only the jobs' own clock. An image goes only in a run at least 7 days after the one that first found it without a memo, so run the jobs twice.

## Tables of a rehearsal

The database of a rehearsal is in `<folder>/account/<resourceName>`: fill the tables of the older release with `openD1("<folder>/account/meep")`.

## An old Worker on new tables

`node <skills>/audit-sync/scripts/build-release.ts <tag>` applies all of the last commit's migrations to the local D1 and builds the release with its own packages. [An old version](../../skills/audit-sync/trying-out.md#an-old-version) goes on from there to the new build.
