# Trying out failures

First read `.agents/project/audit-operations/trying-out.md` in the root of the project, if it exists: it has the examples for that project's app, to change for each item.

A [rehearsal](SKILL.md#the-scripts) covers deploying and updating. For the rest there are functions, for an app on Cloudflare. Files that you add go in the worktree, and are deleted at the end.

## What is logged

In a temporary test as under [What a job or a request uses](../audit/running-the-app.md#what-a-job-or-a-request-uses), give the Worker an `env` with something broken in place of a binding, such as a `DB` whose `prepare` throws. Send a request, run the daily jobs, and read what the test prints.

- To fail only one step, pass on every other call to the real binding, as [`usage.ts`](../audit/scripts/usage.ts) does.
- For a limit, throw the message that Cloudflare documents for it.

The terminal shows more than Cloudflare records, such as the `cause` of an error. [`recorded.ts`](scripts/recorded.ts) runs the built Worker on the local data and returns what Cloudflare hands to a [tail Worker](https://developers.cloudflare.com/workers/observability/logs/tail-workers/): how each run ended, what was printed and what was thrown. [Build the app](../audit/running-the-app.md#build-it) first, stop its server, and use it in a script in the worktree's root: `startRecorded()` returns `fetch(path)` and `runDailyJobs()`, then `records()` for what came of them, and `stop()`. It expects the bindings to be called `DB` and `IMAGES`, and the secrets `PASSPHRASE` and `API_TOKEN`.

How the dashboard shows a record isn't seen here: list that for a person.

## Back to an earlier database

[`local-d1.ts`](../audit/scripts/app/local-d1.ts) copies the local D1 (`saveD1(folder)`) and puts the copy back (`restoreD1(folder)`), as Time Travel does with the real one: R2 and the devices stay as they are. [Build the app](../audit/running-the-app.md#build-it) first, then write a script as [Drive it with a script](../audit/running-the-app.md#drive-it-with-a-script) says: add an entry on a device, save a copy, add another, and put the copy back. Then see what the server holds, what the device shows, and what the daily jobs do on a later day.

- Stop the server before `openD1`, `saveD1` and `restoreD1`, and close what `openD1` returns before you start it again.
- `openD1` runs any SQL, which also makes a job or a request fail on the built app: rename a table, then name it back.
- After `restoreD1`, keep writing to the server until the number of its last change passes the one the devices had: only then does the later harm show (K92), that a device gets new changes again but never those before them.
- For a new database, make only the local D1 anew while the script waits: the bucket keeps its images, as the real one does.
- What answers in place of the server when a limit is reached: `answerWith` in the shared [`failures.ts`](../audit/running-the-app.md#drive-it-with-a-script).

## Tables of a rehearsal

To see an update meet a lot of data, deploy the older release in a rehearsal, fill its tables, and update.

## An old Worker on new tables

Apply all of the last commit's migrations to the local D1, and build the older release with its own packages: that is the state between the migrations and the deploy, and after a deploy that failed. Start the server and use the app as above.
