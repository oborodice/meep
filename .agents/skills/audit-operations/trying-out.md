# Trying out failures

[`rehearse.ts`](SKILL.md#the-scripts) covers deploying and updating. For the rest there are functions, and the examples here to change for each item. Files that you add go in the worktree, and are deleted at the end.

## What is logged

In a temporary test as under [What a job or a request uses](../../project/audit/running-the-app.md#what-a-job-or-a-request-uses), put something broken in place of a binding, and read what the test prints:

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

- To fail only one step, pass on every other call to the real binding, as [`usage.ts`](../audit/scripts/usage.ts) does.
- For a limit, throw the message that Cloudflare documents for it.

The terminal shows more than Cloudflare records, such as the `cause` of an error. [`recorded.ts`](scripts/recorded.ts) runs the built Worker on the local data and returns what Cloudflare hands to a [tail Worker](https://developers.cloudflare.com/workers/observability/logs/tail-workers/): how each run ended, what was printed and what was thrown. [Build the app](../../project/audit/running-the-app.md#build-it) first, stop its server, and use it in a script in the worktree's root:

```ts
import { startRecorded } from "./.agents/skills/audit-operations/scripts/recorded.ts";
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

How the dashboard shows a record isn't seen here: list that for a person.

## Back to an earlier database

[`local-d1.ts`](../audit/scripts/app/local-d1.ts) copies the local D1 and puts the copy back, as Time Travel does with the real one: R2 and the devices stay as they are. [`daily-jobs.ts`](../audit/scripts/app/daily-jobs.ts) runs the daily jobs of a running server, for any day. [Build the app](../../project/audit/running-the-app.md#build-it) first, then write a script as [Drive it with a script](../audit/running-the-app.md#drive-it-with-a-script) says:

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
console.log("device", await app.shown(tab));
await runDailyJobs(server.url, Date.now() + 40 * DAY_MS);

await browser.close();
await server.stop();
```

- Stop the server before `openD1`, `saveD1` and `restoreD1`, and close what `openD1` returns before you start it again.
- `openD1` runs any SQL, which also makes a job or a request fail on the built app: rename a table, then name it back.
- After `restoreD1`, keep writing to the server until its `seq` passes the one the devices had: only then does the later harm show (K92), that a device gets new changes again but never those before them.
- For a new database, [make only the local D1 anew](../../project/audit/running-the-app.md#build-it) while the script waits: the bucket keeps its images, as the real one does.
- The day given to `runDailyJobs` moves only the jobs' own clock. An image goes only in a run at least 7 days after the one that first found it without a memo, so run the jobs twice.
- What answers in place of the server when a limit is reached: `answerWith` in the shared [`failures.ts`](../audit/running-the-app.md#drive-it-with-a-script).

## Tables of a rehearsal

The database of a rehearsal is in `<folder>/account/<resourceName>`. To see an update meet a lot of data, deploy the older release, fill its tables with `openD1("<folder>/account/meep")`, and update.

## An old Worker on new tables

`node <skills>/audit-sync/scripts/build-release.ts <tag>` applies all of the last commit's migrations to the local D1 and builds the release with its own packages: that is the state between the migrations and the deploy, and after a deploy that failed. Start the server and use the app as above. [An old version](../audit-sync/trying-out.md#an-old-version) goes on from there to the new build.
