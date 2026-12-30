# Operations

Each item names what to look at and what is right. The numbers are Meep's own; the line under each heading says where its items come from, and what to read for that part. [How to go through it](../skills/audit-operations/SKILL.md#how-to-go-through-it) says how the parts follow each other.

## Part 1: the first deploy

From [Deploy](../../docs/INSTALL.md#deploy) and [Configuration](../../docs/INSTALL.md#configuration) in INSTALL.md. Read `scripts/deploy.ts`, `scripts/secrets-file.ts`, `cloudflare.config.ts`, `vite/app-config.ts` and `.dev.vars.example`. Try it with [`rehearse.ts`](../skills/audit-operations/SKILL.md#the-scripts), from the latest release and from `next`.

- **K1**: From an empty account, one `npm run deploy` ends with the app deployed, every migration applied and exit code 0.
- **K2**: Each command that the deploy runs, made to fail (`--fail`): the deploy stops there, exits with an error, and the last lines name the command. Nothing after it ran.
- **K3**: Each of them, made to do its work and look failed (`--fail-after`) or, where something real could cause that, to do nothing and look fine (`--skip`), and each question answered with No (`--answer-no`): the deploy never ends with 0 while the app and its tables don't fit together.
- **K4**: After every stop in K2 and K3, the same command run again finishes the job. A half-made Meep (deployed without tables, a database without an app) needs no step that the output or INSTALL.md doesn't give.
- **K5**: While a first deploy is half done, the app that is already reachable stores nothing that is lost later, and what it shows leads the owner back to the deploy.
- **K6**: `.dev.vars.production` missing, without one of the two secrets, with an empty one, or with one that wouldn't arrive at the Worker as written: the owner is told before anything on the account changes. For the last, rehearse with made-up values that hold quotes, `$`, `#` and `\`, and compare them with the secrets that Cloudflare would have got.
- **K8**: `resourceName` with a value that Cloudflare doesn't accept as the name of a Worker, a database or a bucket (capitals, an underscore, too long with `-images` added): refused before anything is made, or by an error that names the setting.
- **K9**: Two Meeps on one account, one name being part of the other (`meep`, `meep-work`): each deploy finds its own database, whatever the order and however many databases the account has.
- **K10**: A Worker, database or bucket of that name that isn't Meep's is already on the account: say what the deploy does to it, and whether the owner is told before.
- **K11**: An `app.config.local.ts` with a mistake (a wrong name, a wrong type, no default export) stops the build with a message that names the file. It never falls back to the defaults, since those are the names of another Meep.
- **K12**: Everything that the deploy needs on the owner's machine is installed by the steps before it, at the version that the release names: Node.js, npm, `cf`. A wrong Node.js version is refused, not run into later.
- **K13**: What the deploy makes on the account and leaves to the owner (the Worker, the database, the bucket, the daily trigger, the secrets) is what `cloudflare.config.ts` declares (the rehearsal prints what it sends), and nothing in it depends on a setting made by hand in the dashboard, which the next deploy would undo.

## Part 2: updates

From [Updating](../../docs/INSTALL.md#updating) and the [hard rules](../../AGENTS.md#hard-rules). Read `scripts/update.ts`, `migrations/`, and what [`releases.ts`](../skills/audit-operations/SKILL.md#the-scripts) prints. Rehearse from each release that has `npm run update`, to the latest one and to `next`.

- **K21**: From each of those releases, `npm run update` ends with the new release checked out, deployed and migrated, also when it skips releases in between.
- **K22**: Each command that the update runs, made to go wrong as in K2 and K3: the message says truthfully which release is checked out and which one is deployed. Compare it with what `rehearse.ts` prints.
- **K23**: After each stop in K22, doing what the message says, and only that, finishes the update. Stopping by Ctrl-C or a closed terminal between two commands leaves the same states; see what the owner has been shown by then.
- **K24**: The update refuses before it changes anything when it can't go on: local changes, a tag that doesn't exist, no mise, no network.
- **K25**: The owner's two files survive every way an update can end, and the new release reads them as the old one did. A new required secret or setting stops the deploy by its name before anything on the account changes.
- **K26**: Between the migrations and the deploy, and after a deploy that failed, the old Worker works on the new tables: write, edit, trash, sync, and the daily jobs. Try each pair with [`build-release.ts`](../skills/audit-operations/trying-out.md#an-old-worker-on-new-tables).
- **K27**: Going back to the release before is possible, or the owner is told in the release notes that it isn't: `npm run update` to the older release, then the old app on devices that had the new one. Look also at the way back that Cloudflare offers, an earlier version of the Worker, which leaves D1 as it is.
- **K28**: A migration that fails halfway, by a wrong statement or by a limit: what D1 keeps of it, whether running the update again goes on or gets stuck, and whether the app works until then.
- **K29**: The migrations since the last release finish within D1's limits (time for a query, rows written in a day, storage) on the [large Meep](../skills/audit-operations/SKILL.md#a-large-meep), and memos sent meanwhile aren't lost.
- **K30**: Two deploys at once, or an update started again while one still runs, don't apply a migration twice or leave an older Worker deployed without a word.
- **K31**: A device that was offline during several releases comes back with unsent changes: it reaches the new version by itself or by the button, and the owner needs no step that the release notes don't give. The pairs of versions themselves belong to `audit-sync` (its V items).
- **K32**: A tool that uses `/api/v1` gets correct answers or a retryable error throughout an update, never wrong data.
- **K33**: The steps that an update needs beyond the command (a changed default, a renamed file, a new name on the account) are found by comparing the releases as `releases.ts` does, and are in the notes of that release.

## Part 3: the daily jobs

From the comments at `scheduled` in `worker/index.ts` and `triggers` in `cloudflare.config.ts`. Read `worker/trash.ts` and `worker/image-cleanup.ts` too. Try them in a [temporary test](../skills/audit/running-the-app.md#what-a-job-or-a-request-uses) and on the [built app](../skills/audit-operations/trying-out.md#back-to-an-earlier-database).

- **K41**: The trigger is part of what is deployed, and runs the jobs of the version that is deployed. The build's `worker.config.json` lists it.
- **K42**: On the large Meep, one run stays within the limits of the free plan for a scheduled run: queries, subrequests, time, memory, and the size of one statement and of a batch.
- **K43**: When there is more to do than one run manages, what is done stays done and the next run goes on. A run that always starts with the same work and always stops at the same place never finishes.
- **K44**: Each step of the jobs made to fail: the others still run, nothing is deleted on the strength of an answer that didn't come or came in part, and the run counts as failed.
- **K45**: Days without a run (the free plan's limit reached, Cloudflare failing, a broken release): the next run catches up. Nothing waits for a run on one particular day.
- **K46**: A run that has nothing to do, comes late or twice, or goes on while an owner restores a memo or deploys deletes nothing that is still wanted.
- **K47**: Everything that expires or is replaced is removed by some job or request: memos in the trash, images that no memo has, sign-ins that ended, records of failed sign-ins. List what each table and the bucket gain in normal use, and what takes it away again.
- **K48**: What the owner was promised about time holds with the daily rhythm: the days that the app names for the trash, against the day on which a memo really goes.
- **K49**: When the jobs have failed for weeks, the owner can find out before a limit is reached: say where it shows, the dashboard's Cron Events included, and whether INSTALL.md leads there.

## Part 4: the free plan

From [Platform](../../docs/ARCHITECTURE.md#platform) and Cloudflare's own pages, which [`limits.ts`](../skills/audit-operations/SKILL.md#the-scripts) reads. Read `shared/send.ts`, `shared/api.ts` and `worker/validate.ts` for what follows a refusal. How much a query reads and how to make it cheaper belongs to `audit-performance`; these items ask whether the owner runs into a limit, and what happens then.

- **K51**: Every limit that `limits.ts` prints for the free plan and that Meep can meet has a place in the code or a reason: make a table of the limit, what in Meep counts towards it, and how much the large Meep uses.
- **K52**: A normal day on the large Meep stays within the daily limits: requests, rows read and written, R2 operations. Multiply what [`usage.ts`](../skills/audit/running-the-app.md#what-a-job-or-a-request-uses) counts for each request by how often the app sends it.
- **K53**: An unusual day stays within them too, or the owner is told what to expect: a new device signing in, every device after a cleared browser, a thousand memos deleted, a hundred images added.
- **K54**: The longest request that the app can send (the longest memo, the most images, the most categories) stays within D1's sizes for a row, a statement and its parameters, and within the request size.
- **K55**: Storage: what D1 and R2 hold for each memo and image, rows that are kept after deleting included, and after how many years of such use a limit comes.
- **K56**: The database full: what a write answers, that the device keeps the change and says so, and that deleting makes room again. Deleting must not need a write that is refused too.
- **K57**: The day's requests used up: `/api/` answers with Cloudflare's own page or status, not Meep's. The app takes no such answer for a success, a sign-out or a refusal that drops a change, and it opens and works offline until the next day.
- **K58**: D1's or R2's daily limit reached: the same for the errors that the bindings then throw, for reads, writes, images and signing in.
- **K59**: After a limit is lifted, everything that waited is sent without the owner doing something, and the waiting devices don't use up the new day at once by retrying.
- **K60**: What the app tells the owner in K56 to K58 is true, and the owner has a way to learn which limit it was.
- **K61**: What an account shares between everything on it (triggers, databases, requests, storage): a second Meep or another project on the account fits, or INSTALL.md says what is shared.
- **K62**: The Worker and its files stay within the limits for size, number of files and startup time, with room for growth. Take the sizes and the number of files that the deploy prints in a rehearsal. The startup time there is made up, since only a real deploy measures it: list it for a person.
- **K63**: Everything that Meep uses is part of the free plan today, without a card or a trial, and nothing it uses has a date for its end on Cloudflare's pages.

## Part 5: what the logs show

From [Logs](../../docs/INSTALL.md#logs) and "Error responses" in [Server](../../docs/ARCHITECTURE.md#server). Read `worker/index.ts` and `worker/validate.ts`, and search for `console.` in `worker/`. Make things fail as in [What is logged](../skills/audit-operations/trying-out.md#what-is-logged). What the logs must not hold, and whether an attack shows in them, belongs to `audit-security`.

- **K71**: Each kind of failure on the server (D1 failing, R2 failing, a secret missing, a bug that throws, a refused input) leaves a line, and someone who has only the log can tell from it which part failed and at which request.
- **K72**: A failed run of the daily jobs shows as failed, and the log says which step failed and why, also when two did. Look with [`recorded.ts`](../skills/audit-operations/trying-out.md#what-is-logged): a test prints more than is recorded.
- **K73**: What goes wrong without an exception is there too: a job that skipped something, an answer that Meep refused on purpose and that makes the app stop syncing.
- **K74**: Normal use logs nothing as an error, so that an error stands out. Use the app for a while against the local server and read its output.
- **K75**: The logs are switched on by the configuration that is deployed, for requests and for scheduled runs, with no sampling that would lose the one line that counts. Look at the default values of `observability` at the installed `cf`.
- **K76**: The lines are short enough for the limit on one request's logs, and few enough for the free plan's daily amount, also while a device retries all day.
- **K77**: The owner can still read what happened yesterday: how long Cloudflare keeps the logs on the free plan, and whether INSTALL.md leads to them or only to what happens from now on.
- **K78**: The command in INSTALL.md exists in the installed `cf` with those flags (`--help`), and shows scheduled runs as well as requests.
- **K79**: What fails on a device and never reaches the server can be told to someone: the app says that something is wrong, and the browser's console names it.
- **K80**: From what is logged, the owner can tell which release wrote it, or find out in another way which release is deployed.

## Part 6: getting data back

From [Setting the D1 database back](../../docs/INSTALL.md#setting-the-d1-database-back) and [Recreating the D1 database](../../docs/INSTALL.md#recreating-the-d1-database) in INSTALL.md, and D1's [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/). For each item, say what is lost for good, what comes back, by which steps, and whether the owner finds them in INSTALL.md. Imitate it as in [Back to an earlier database](../skills/audit-operations/trying-out.md#back-to-an-earlier-database), with one device that was in use the whole time, one with unsent changes and a new one.

- **K91**: The database set back to an earlier time, with devices that have synced since: memos written, changed and deleted after that time, on the server and on each device, right after the next sync.
- **K92**: The same devices a day of use later, and two that were closed during the restore, one last open before the point it went back to and one after: every new change on one reaches the others, or the steps for the owner see to it. Compare how far a device has synced with the number the server hands out next.
- **K93**: Images after setting the database back: memos that come back, such as those that a wrong `DELETE` had removed, name images that a daily job may have deleted since. Compare how far back D1 goes on the free plan with how long an image without a memo is kept.
- **K94**: Images that the restored database doesn't know: they aren't deleted while a device could still bring their memo back.
- **K95**: The database deleted or made anew: the steps in INSTALL.md, followed to the letter on all three devices, end with devices that sync, and lose nothing that they don't name.
- **K96**: The bucket lost or emptied: which images come back from devices by themselves, and what the others show.
- **K97**: The Worker deleted while the database and the bucket remain: a deploy finds them again, with all data, and the daily trigger too.
- **K98**: The clone lost, with both files in it: the owner can set up a new one for the same Meep. What must be known (`resourceName`, the release that is deployed) can be looked up on the account, and new secrets keep the devices signed in or the owner is told.
- **K99**: `resourceName` changed by mistake and deployed: the old data is untouched, and setting the name back brings it back.
- **K100**: A memo, a category or everything deleted by mistake: within what time and by which step it comes back, for the trash, for a permanent deletion and for a tool that emptied the list through `/api/v1`.
- **K101**: The only copy of a memo: list every moment at which one place alone holds it (a device before it has sent, the server after devices signed out), and whether the owner is told before that place is cleared.
- **K102**: Before a step that can't be undone (a restore, a deploy with migrations, a query that deletes), the owner has a point to come back to that lies within the time the free plan keeps.

## Part 7: releases

From [Releasing](../../docs/CONTRIBUTING.md#releasing) in CONTRIBUTING.md. Read what [`releases.ts`](../skills/audit-operations/SKILL.md#the-scripts) prints.

- **K111**: For each release, `package.json`, `package-lock.json` and the tag name the same version, the tag is on `main`, and there is a published release for it.
- **K112**: INSTALL.md at each tag, and on `main` today, checks out a release that exists. On `main` it is the latest one.
- **K113**: The steps of "Releasing" in their order, stopped after each one: no moment leaves self-hosters with a release that they are sent to but can't install, or a published one that doesn't work.
- **K114**: The notes of each release say what an owner has to do or know beyond the command: compare them with the differences that `releases.ts` prints and with the changes that a user notices. A change that is found in part 2 to need a step is there.
- **K115**: The version number tells what kind of release it is, by the rule in "Releasing".
- **K116**: What a release was tested with is what an owner installs: the lockfile, the Node.js version and `cf` at the tag still install today. A rehearsal that starts at each tag shows it.
- **K117**: INSTALL.md names a way to learn that there is a new release, or that the one an owner runs has a serious fault. When a release is taken back, an owner who already has it learns that too.
- **K118**: What is on `main` and not released yet can be released: nothing half done, and nothing that only works together with a change still to come.

## Part 8: license notices

From the license texts of the packages, which ask that their notice goes along with each copy. A deployed Meep hands copies to the browsers that open it. Read `vite/licenses.ts` and what [`bundled-licenses.ts`](../skills/audit-operations/SKILL.md#the-scripts) prints.

- **K121**: Every package whose code or CSS is in the files that browsers download has its section in `licenses.txt`, in the build that `npm run deploy` makes.
- **K122**: Each of those sections has the copyright line and the full text that its license asks for. For one without a text, look in the package and its repository for what it ships.
- **K123**: What is in the output without being a package of its own is covered too: code compiled into WebAssembly, code copied into another package, fonts, icons and images in `public/` and `src/`.
- **K124**: A `NOTICE` file that an Apache-2.0 package ships goes along with its license.
- **K125**: No license in the output asks for more than a notice (the source on request, the same license for Meep), and none is missing or unknown. Search the lockfile's `license` fields for what isn't MIT, ISC, BSD or Apache-2.0.
- **K126**: `licenses.txt` can be opened on a deployed Meep, also with the Service Worker installed, and the text shown is that of the deployed release.
- **K127**: Meep's own `LICENSE` fits `package.json` and README.md, and what was taken from elsewhere into this repository names its source and license.
