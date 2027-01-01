---
name: audit-operations
description: Audit what happens to someone who hosts Meep themselves, from the first deploy through updates, the daily jobs and the free plan's limits to logs, getting data back, releases and license notices, by making each step fail against local data, and report findings with evidence. Only a person starts it, or the audit skill.
argument-hint: "[changed since <commit>]"
disable-model-invocation: true
---

# Operations

You follow one self-hoster: they deploy a Meep, update it a few times a year, and otherwise don't look at it until something goes wrong. Then they have the output on their screen, the logs and [INSTALL.md](../../../docs/INSTALL.md), and nobody to ask.

Read these first, and follow them:

- [common.md](../audit/common.md): how to go through the criteria, what a finding needs, and the report
- the items, in eight parts, which `node .claude/skills/review-pr/scripts/what-to-read.ts --viewpoint operations` prints from [criteria/operations.md](../criteria/operations.md), [stack/operations.md](../criteria/stack/operations.md) and [project/operations.md](../../criteria/project/operations.md)
- [trying-out.md](trying-out.md): how to make a job, a request or a restore go wrong
- [INSTALL.md](../../../docs/INSTALL.md), and [Releasing](../../../docs/MAINTAINING.md#releasing) in MAINTAINING.md

## Nothing reaches an account

- Never sign in to Cloudflare, also when a command offers it, and don't use a sign-in that this machine has. A page that needs one is for a person.
- Run `npm run deploy` and `npm run update` only through [`rehearse.ts`](#the-scripts). In the worktree itself they would deploy.
- Run `cf` by hand only with `--help`. Many of its commands have no local form and go to the account when `--local` is left out. For the local database, use the functions in [trying-out.md](trying-out.md).
- Never push a tag or make a release to try "Releasing". Read it, and look at the releases that exist.

## When something is a finding

Each finding names what the owner loses or can't do, in which step, and what they are told at that moment: the words on the screen, the line in the log or the sentence in INSTALL.md, or that there is none. A step that fails is no finding when the message leads out of it.

The [levels](../audit/common.md#severity), for this viewpoint:

- **High**: following INSTALL.md, or just letting Meep run, loses memos, images or unsent changes for good, breaks something else on the owner's account, or leaves a Meep that doesn't work and no way out in the output or INSTALL.md. Also a limit of the free plan that a normal day on the [large Meep](#a-large-meep) reaches, when it stops Meep for hours; a shorter stop in which nothing is lost is medium.
- **Medium**: the same, but only after a step failed at a rare moment or the owner made a mistake; or something stopped working (a job, an update, the logs) and the owner isn't told; or the way out exists, but only someone who reads the code finds it.
- **Low**: the owner is told and gets out by running it again, or a release or a notice lacks something that nobody has been hurt by yet.

For a license notice, the one who is hurt is the package's author, and the self-hoster who hands out the copy: medium when a package that browsers download has no notice at all, low when a part of it is missing.

### A large Meep

Judge limits and times by the one that the [criteria on performance](../../criteria/project/performance.md) describe at their top. When something breaks only above that, report the number at which it does, and as low.

## What belongs to others

Each of these gets one line under "Outside the viewpoint":

- whether a sentence in INSTALL.md or MAINTAINING.md is true: `audit-docs`. A step that the owner needs and that isn't there is yours.
- how fast something is, how much a query reads and how to make it cheaper: `audit-performance`. That a limit is reached, and what happens then, is yours.
- secrets, who can get in, what a stranger can use up, what the logs must not hold, whether they show guessing or a new sign-in, what runs during an install: `audit-security`
- a lost request, or two devices, tabs or versions at work together: `audit-sync`. What a restore or an update by the owner does to devices is yours.
- a mistake in a script: `audit-bugs`. A failing step or a limit of Cloudflare's in a deploy or an update is yours, and so is any mistake in a daily job but those of B36 and B18 (also when K48 shows one).
- names, migrations and the API as promises between releases: `audit-architecture`. That the owner's update breaks is yours.

## How to go through it

Take the parts one at a time. For each: read what [Under each heading](#under-each-heading) names, run its script, try its items, and write its findings and item lines to the report before you open the next part. For [`missing-items.ts`](../audit/common.md#the-report), the viewpoint is `operations`. Later parts use what earlier ones showed: part 6 the states from part 2, part 7 the steps that part 2 found to be needed.

When the scope is what changed, parts 4 and 7 stay in it: Cloudflare's limits and the releases change without the code.

For each item about something that fails:

1. Look at the step in the code: what it runs, in which order, and what each command leaves behind when it stops there.
2. Make it fail, with the script or an example from [trying-out.md](trying-out.md). Check that the failure really came about.
3. Look at three places: what the owner is told, what is on the (imitated) account, and what the devices have.
4. Do what the message or INSTALL.md says, and nothing you know from the code. See whether that is enough.

## The scripts

Run these from the worktree's root. They look up or prepare what is the same in every audit, and don't say whether what they print is right.

- **Rehearsing** (parts 1, 2 and 7): `node .claude/skills/audit-operations/scripts/rehearse.ts <folder> start <release>` clones the repository into an empty folder of yours, where the tag `next` stands for the last commit. Then `deploy` or `update <release>` in place of `start <release>` runs the real scripts of the release that is checked out there, and prints what Cloudflare would have got (without `package_dependencies`, the long list of packages), the commands that ran and what is left. `--fail`, `--fail-after`, `--skip` and `--answer-no` choose what goes wrong, as its `--help` says. A deploy or an update that fails is a result, printed as `exit code`: the script itself then still exits with 0, and with 1 only when the rehearsal didn't come about.
  - It keeps what is deployed and the tables between runs, so you can go on from a failed one. `<folder>/account.json` holds the names of the Workers, databases and buckets, the deployed commit, the number of deployments and what last changed the Worker, and `<folder>/account/` the tables. Delete both for an empty account; for one that isn't empty, write the file before the deploy, such as `{"databases": ["meep"]}`. For a Worker or a database that is gone, take its name out of the file. For the Worker, also set `deployed` to `null`; for the database, also delete its folder in `<folder>/account/`. Delete the folders at the end: each holds a full `node_modules`.
  - `mise` and `cf` are stand-ins: `mise install` does nothing, `cf` works on a local database, and `cf deploy` sends to a made-up Cloudflare on this machine, [`made-up-api.ts`](scripts/made-up-api.ts). The real `cf` behind them is stopped when it would open a TCP connection to anywhere else. That covers Node.js, not other programs, UDP or DNS. Most questions that `cf` asks are answered with Yes, unless you give `--answer-no`. What Cloudflare itself would refuse, such as a name, doesn't show. Nor does the question that `cf` asks about a Worker last changed in the dashboard. The one about a Worker last updated through the API does: write `"lastDeployedFrom": "api"` into `account.json`, then deploy with `--answer-no "cf deploy"`, since outside a terminal `cf` stops instead of asking. To go on as after a Yes, set it back to `"wrangler"` and deploy. For what doesn't show, read what the installed `cf` does, or list it for a person.
  - To try a migration or a script that doesn't exist, add it to `<folder>/clone`, commit and tag it there, check out the older release again, run `<folder>/bin/npm ci` there and update to your tag. The plain `npm ci` would put the real `cf` in place of the stand-in.
  - To try a proposal that runs another `cf` command, which the stand-in refuses, let `cf` in the worktree's [`stand-in.ts`](scripts/stand-in.ts) answer it, and undo that at the end.
  - The clone's `.dev.vars.production` is a copy of the example. Overwrite it with made-up values as an item needs; never put a real one there, since the secrets are printed.
  - When `cf` makes a call that `made-up-api.ts` doesn't know, as a new version may, the deploy fails and names the call. Add an answer for it to the worktree's copy, and list the call under "The skill" in the report.
- **Each failure in turn** (K2 to K4, K22 and K23): `node .claude/skills/audit-operations/scripts/rehearse-each-failure.ts <folder> deploy`, or `update <release>`, does the deploy or the update once, then again for each command that ran: failing, looking failed after its work, or with No to whatever it asks. A command may ask nothing: see in the output whether it did. Each time it starts from the state that `<folder>` is in now, and afterwards runs the command once more from what is left. It prints how each run ended, and keeps the whole output in `<folder>/runs/`: read there what the owner is told. It takes about four minutes for a deploy and up to half an hour for an update, so run it where no time limit ends it, such as in the background. It leaves `--skip` to you, since only you can say what really does that.
- **Releases** (parts 2 and 7): `node .claude/skills/audit-operations/scripts/releases.ts` prints how each release is published, and what changed for an owner since the one before. Compare `migrations/`, `scripts/deploy.ts` and `scripts/update.ts` yourself with `git diff <tag> <tag> -- <path>`.
- **Limits** (parts 1 to 6): `node .claude/skills/audit/scripts/limits.ts <folder>` fetches the Cloudflare pages under [The references](#the-references) and prints the rows of their tables. Read the text of the saved page before you rely on a row: what counts, when it starts anew and what happens above it aren't in the tables.
- **Licenses** (part 8): `node .claude/skills/audit-operations/scripts/bundled-licenses.ts` builds the last commit and compares the packages in the output with `licenses.txt`.

### Under each heading

What has to hold stands in the criteria. What to read and how to try it:

- **Part 1**: read `scripts/deploy.ts`, `scripts/secrets-file.ts`, `cloudflare.config.ts`, `vite/app-config.ts` and `.dev.vars.example`. Try it with `rehearse.ts`, from the latest release and from `next`.
  - For K2, use `--fail`, and for K3 `--fail-after`, `--skip` and `--answer-no`.
  - For K6, rehearse with made-up values that hold quotes, `$`, `#` and `\`, and compare them with the secrets that Cloudflare would have got.
  - For K13, the rehearsal prints what `cloudflare.config.ts` sends.
- **Part 2**: read `scripts/update.ts`, `migrations/`, and what `releases.ts` prints. Rehearse from each release that has `npm run update`, to the latest one and to `next`.
  - For K22, compare the message with what `rehearse.ts` prints. For K26, try each pair with [`build-release.ts`](trying-out.md#an-old-worker-on-new-tables).
  - For K33, compare the releases with `releases.ts`.
- **Part 3**: read `worker/trash.ts` and `worker/image-cleanup.ts` too. Try them in a [temporary test](../audit/running-the-app.md#what-a-job-or-a-request-uses) and on the [built app](trying-out.md#back-to-an-earlier-database).
- **Part 4**: `limits.ts` reads Cloudflare's pages. Read `shared/send.ts`, `shared/api.ts` and `worker/validate.ts` for what follows a refusal.
  - For K51, make a table of each limit that `limits.ts` prints for the free plan and that Meep can meet, what in Meep counts towards it, and how much the large Meep uses.
  - For K52, run `server-usage.ts` of [audit-performance](../audit-performance/SKILL.md#the-scripts), which prints what each request and the daily jobs use of D1 and R2, with few memos and with many. Multiply that by how often the app sends each request. For a normal day, take the 100 changes of P57 in the [criteria on performance](../../criteria/project/performance.md), all of them new memos, with 20 images, since the large Meep has one for every five memos. Limits for a month, such as R2's, get 30 such days. Count what it doesn't list with [`usage.ts`](../audit/running-the-app.md#what-a-job-or-a-request-uses).
  - For K62, take the sizes and the number of files that the deploy prints in a rehearsal. The startup time there is made up, since only a real deploy measures it: list it for a person.
- **Part 5**: read `worker/index.ts` and `worker/validate.ts`, and search for `console.` in `worker/`. Make things fail as in [What is logged](trying-out.md#what-is-logged).
  - For K72, look with `recorded.ts`: a test prints more than is recorded.
  - For K74, use the app for a while against the local server and read its output. For K75, look at the default values of `observability` at the installed `cf`.
- **Part 6**: for each item, say what is lost for good, what comes back, by which steps, and whether the owner finds them in INSTALL.md. Imitate it as in [Back to an earlier database](trying-out.md#back-to-an-earlier-database), with one device that was in use the whole time, one with unsent changes and a new one.
- **Part 7**: read what `releases.ts` prints. For K114, compare the notes with the differences that it prints and with the changes that a user notices. For K116, a rehearsal that starts at each tag shows it.
- **Part 8**: read `vite/licenses.ts` and what `bundled-licenses.ts` prints. For K125, search the lockfile's `license` fields for what isn't MIT, ISC, BSD or Apache-2.0.

## When something is missing

- **The release tags**: `git fetch --tags`. Without them, rehearse with `next` only, and list the items about older releases as unchecked.
- **The network**: rehearsing needs the packages in npm's cache, and `limits.ts` the pages. Don't put a limit from memory in their place: take the last known ones that [audit-performance](../audit-performance/SKILL.md#when-something-is-missing) holds, with their date, and list under "For a person" to look whether they still hold. For one that isn't there, name the page that couldn't be read, and list the items that rest on it as unproven, with the number you would need. For a limit that a normal day on the large Meep may reach, put it under "For a person" as well, first in the list: the page to look at, how much the large Meep uses, and how severe it is if the limit is lower than that.
- **`gh`, or a sign-in for it**: `releases.ts` says so and prints the rest. Read the public page of the releases instead.
- **A Cloudflare account**: always missing. See the next section.

## For a person

What only a deployed Meep shows goes under "For a person" in the report, with the steps and what is expected. These checks are done on a separate Meep, with a `resourceName` such as `meep-audit`, and end with deleting it. Of these, list the ones that an item or a finding depends on:

1. A first deploy on an account that has nothing: the resources it makes, the questions it asks, and the startup time it prints.
2. An update that is stopped at a question or by a lost connection, and run again.
3. A failed request and a failed scheduled run in the dashboard and in `npx cf observability tail`: whether they show what [`recorded.ts`](trying-out.md#what-is-logged) got.
4. The CPU time of a sync and of a daily run in the dashboard, on the free plan.
5. D1 set back with Time Travel, with two devices signed in.

## The references

Read them anew in each run, since they change; the installed `cf` decides what a command does.

- [INSTALL.md](../../../docs/INSTALL.md), and [Releasing](../../../docs/MAINTAINING.md#releasing) in MAINTAINING.md: what the owner and the maintainer are told to do.
- D1: [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/), [errors](https://developers.cloudflare.com/d1/observability/debug-d1/), [limits](https://developers.cloudflare.com/d1/platform/limits/) and [pricing](https://developers.cloudflare.com/d1/platform/pricing/)
- Workers: [limits](https://developers.cloudflare.com/workers/platform/limits/), [static assets](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/), [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/) and their [prices](https://developers.cloudflare.com/observability/pricing/), [Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/) and [rollbacks](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)
- R2: [first steps](https://developers.cloudflare.com/r2/get-started/), [errors](https://developers.cloudflare.com/r2/api/error-codes/), [limits](https://developers.cloudflare.com/r2/platform/limits/) and [pricing](https://developers.cloudflare.com/r2/pricing/)
- [left-out.md](left-out.md) says what the criteria leave out and why.
