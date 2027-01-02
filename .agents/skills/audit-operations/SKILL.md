---
name: audit-operations
description: Audit what happens to someone who hosts the app themselves, from the first deploy through updates, the daily jobs and the platform's limits to logs, getting data back, releases and license notices, by making each step fail against local data, and report findings with evidence. Only a person starts it, or the audit skill.
argument-hint: "[changed since <commit>]"
disable-model-invocation: true
---

# Operations

First read `.agents/project/audit-operations.md` in the root of the project, if it exists: it says what holds there beyond this page, such as the documents for the owner and the scripts that rehearse a deploy.

You follow one owner: they deploy the app, update it a few times a year, and otherwise don't look at it until something goes wrong. Then they have the output on their screen, the logs and the documentation that the project gives them, and nobody to ask.

Read these next, and follow them:

- [common.md](../audit/common.md): how to go through the criteria, what a finding needs, and the report
- the items, in eight parts, which `node <skills>/review-pr/scripts/what-to-read.ts --viewpoint operations` prints from [criteria/operations.md](../criteria/operations.md), [stack/operations.md](../criteria/stack/operations.md) and the project's own criteria
- [trying-out.md](trying-out.md): how to make a job, a request or a restore go wrong
- the documentation for the owner, and what the maintainer is told to do for a release

## Nothing reaches an account

- Never sign in to the platform, also when a command offers it, and don't use a sign-in that this machine has. A page that needs one is for a person.
- Run the commands that deploy and update only in a [rehearsal](#the-scripts). In the worktree itself they would deploy.
- On Cloudflare, run `cf` by hand only with `--help`. Many of its commands have no local form and go to the account when `--local` is left out. For the local database, use the functions in [trying-out.md](trying-out.md).
- Never push a tag or make a release to try the steps of one. Read them, and look at the releases that exist.

## When something is a finding

Each finding names what the owner loses or can't do, in which step, and what they are told at that moment: the words on the screen, the line in the log or the sentence in the documentation, or that there is none. A step that fails is no finding when the message leads out of it.

The [levels](../audit/common.md#severity), for this viewpoint:

- **High**: following the documentation, or just letting the app run, loses entries, images or unsent changes for good, breaks something else on the owner's account, or leaves an app that doesn't work and no way out in the output or the documentation. Also a limit of the plan that a normal day on the [large data](#the-large-data) reaches, when it stops the app for hours; a shorter stop in which nothing is lost is medium.
- **Medium**: the same, but only after a step failed at a rare moment or the owner made a mistake; or something stopped working (a job, an update, the logs) and the owner isn't told; or the way out exists, but only someone who reads the code finds it.
- **Low**: the owner is told and gets out by running it again, or a release or a notice lacks something that nobody has been hurt by yet.

For a license notice, the one who is hurt is the package's author, and the owner who hands out the copy: medium when a package that browsers download has no notice at all, low when a part of it is missing.

### The large data

Judge limits and times by the same as [audit-performance](../audit-performance/SKILL.md#the-large-data). When something breaks only above that, report the number at which it does, and as low.

## What belongs to others

Each of these gets one line under "Outside the viewpoint":

- whether a sentence in the documentation is true, and a step that is missing from installing or updating while all goes well, also when K1 or K12 shows it: `audit-docs` (W21, W22). A step that is missing once something failed, or for the logs, the limits, a changed secret, a lost device or getting data back, is yours.
- how fast something is, how much a query reads and how to make it cheaper, and whether one run of the daily jobs stays within the limits for a run (P74): `audit-performance`. That any other limit is reached, and what happens at each, is yours.
- secrets, who can get in, what a stranger can use up, what the logs must not hold, whether they show guessing or a new sign-in, what runs during an install: `audit-security`
- a lost request, or two devices, tabs or versions at work together: the project's own viewpoint for these, if it has one. What a restore or an update by the owner does to devices is yours.
- a mistake in a script: `audit-bugs`. A failing step or a limit of Cloudflare's in a deploy or an update is yours, and so is any mistake in a daily job but those of B36 and B18.
- names, migrations and the API as promises between releases: `audit-architecture`. That the owner's update breaks is yours.

## How to go through it

Take the parts one at a time. For each: read what [Under each heading](#under-each-heading) names, run its script, try its items, and write its findings and item lines to the report before you open the next part. For [`missing-items.ts`](../audit/common.md#the-report), the viewpoint is `operations`. Later parts use what earlier ones showed: part 6 the states from part 2, part 7 the steps that part 2 found to be needed.

When the scope is what changed, parts 4 and 7 stay in it: Cloudflare's limits and the releases change without the code.

For each item about something that fails:

1. Look at the step in the code: what it runs, in which order, and what each command leaves behind when it stops there.
2. Make it fail, in a [rehearsal](#the-scripts) or as in [trying-out.md](trying-out.md). Check that the failure really came about.
3. Look at three places: what the owner is told, what is on the (imitated) account, and what the devices have.
4. Do what the message or the documentation says, and nothing you know from the code. See whether that is enough.

## The scripts

Run these from the worktree's root. They look up or prepare what is the same in every audit, and don't say whether what they print is right. Those that rehearse a deploy, list the releases and compare the licenses are a project's own, and its file under `.agents/project/` says how to run them: where there is none, do the same by hand.

- **Rehearsing** (parts 1, 2 and 7): a deploy or an update in a clone in an empty folder of yours, with made-up secrets, where a stand-in takes the place of every command that would reach the account or install tools. It answers as the platform would, and keeps what it got: what is deployed, the tables, the secrets. So you can go on from a failed run, and see afterwards what the owner has on the account.
  - Choose what goes wrong: a command fails (K2), does its work and then looks failed, does nothing and looks fine, or has its question answered with No (K3). For K2 to K4, K22 and K23, do this for each command in turn, each time from the same state, then run the command once more from what is left.
  - What the stand-in can't show, such as a name that the platform refuses, read in the installed tool, or list it for a person.
  - Delete the folder at the end.
- **Releases** (parts 2 and 7): list how each release is published, and what changed for an owner since the one before: versions, tools, secrets and settings. Compare the migrations and the scripts that deploy and update with `git diff <tag> <tag> -- <path>`.
- **Limits** (parts 1 to 6): on Cloudflare, `node <skills>/audit/scripts/limits.ts <folder>` fetches the Cloudflare pages under [The references](#the-references), apart from those on import and export and on source maps, and prints the rows of their tables. Read the text of the saved page before you rely on a row: what counts, when it starts anew and what happens above it aren't in the tables.
- **Licenses** (part 8): build the last commit with source maps, which show the packages in the output, and compare those with the file of notices.

### Under each heading

What has to hold stands in the criteria. What to read and how to try it:

- **Part 1**: read the script that deploys, and where the configuration, the settings and the secrets are read. Rehearse it, from the latest release and from the last commit.
  - For K6, rehearse with made-up values that hold quotes, `$`, `#` and `\`, and compare them with the secrets that the platform would have got.
  - For K13, look at what the deploy sends in the rehearsal.
- **Part 2**: read the script that updates, the migrations, and the list of the releases. Rehearse from each release that has the command that updates, to the latest one and to the last commit.
  - For K22, compare the message with what the rehearsal left.
  - For K26, try each pair as in [An old Worker on new tables](trying-out.md#an-old-worker-on-new-tables): first use the old version, then start the new one on the rows that it wrote.
  - For K30, rehearse the newer release, then check out the older one in the same folder, install its packages and deploy.
  - For K33, compare the releases by that list, and name what an owner has to know before the next one. Whether a pull request said so stays open, since [past ones aren't read](../audit/common.md#bounds); K114 holds the notes against it.
- **Part 3**: read the code of each job. Try them in a [temporary test](../audit/running-the-app.md#what-a-job-or-a-request-uses) and on the [built app](trying-out.md#back-to-an-earlier-database). For K41, on Cloudflare, the build's `worker.config.json` lists the trigger.
- **Part 4**: `limits.ts` reads Cloudflare's pages; for another platform, read its own. Read the code that sends, and the server's checks, for what follows a refusal.
  - For K51, make a table of each limit that `limits.ts` prints for the plan and that the app can meet, what in the app counts towards it, and how much the large data uses.
  - For K52, measure what each request and the daily jobs use of D1 and R2, with few entries and with many, as [audit-performance](../audit-performance/SKILL.md#the-scripts) does. Multiply that by how often the app sends each request. For a normal day, take the number of changes a day that the project's criteria name, all of them new entries, with as many images as the large data has for so many. Limits for a month, such as R2's, get 30 such days. Count what isn't measured there with [`usage.ts`](../audit/running-the-app.md#what-a-job-or-a-request-uses).
  - For K62, take the sizes and the number of files that the deploy prints in a rehearsal.
- **Part 5**: read where the server takes requests and refuses them, and search its code for `console.`. Make things fail as in [What is logged](trying-out.md#what-is-logged).
  - For K72, look at [what is recorded](trying-out.md#what-is-logged): a test prints more than that.
  - For K74, use the app for a while against the local server and read its output. For K75, on Cloudflare, look at the default values of `observability` at the installed `cf`.
- **Part 6**: for each item, say what is lost for good, what comes back, by which steps, and whether the owner finds them in the documentation. Imitate it as in [Back to an earlier database](trying-out.md#back-to-an-earlier-database), with one device that was in use the whole time, one with unsent changes and a new one. K103 is for reading only, since a copy is taken from an account.
- **Part 7**: read the list of the releases. For K114, compare the notes with the differences in it and with the changes that a user notices. For K116, a rehearsal that starts at each tag shows it.
- **Part 8**: read what makes the file of notices, and compare as [the scripts](#the-scripts) say. For K125, search the lockfile's `license` fields for what isn't MIT, ISC, BSD or Apache-2.0.

## When something is missing

- **The release tags**: `git fetch --tags`. Without them, rehearse with the last commit only, and list the items about older releases as unchecked.
- **The network**: rehearsing needs the packages in the package manager's cache, and `limits.ts` the pages. Don't put a limit from memory in their place: take the last known ones that [audit-performance](../audit-performance/SKILL.md#when-something-is-missing) holds, with their date, and list under "For a person" to look whether they still hold.
  - For a limit that isn't there, name the page that couldn't be read, and list the items that rest on it as unproven, with the number you would need.
  - For a limit that a normal day on the large data may reach, put it under "For a person" as well, first in the list: the page to look at, how much the large data uses, and how severe it is if the limit is lower than that.
- **`gh`, or a sign-in for it**: read the public page of the releases instead.
- **An account at the platform**: always missing. See the next section.

## For a person

What only a deployed app shows goes under "For a person" in the report, with the steps and what is expected. These checks are done on a separate copy of the app, under a name of its own on the account, and end with deleting it. Of these, which are written for Cloudflare, list the ones that an item or a finding depends on:

1. A first deploy on an account that has nothing: the resources it makes, the questions it asks, and the startup time it prints.
2. An update that is stopped at a question or by a lost connection, and run again.
3. A failed request and a failed scheduled run in the dashboard and in `cf observability tail`: whether they show what the [local run](trying-out.md#what-is-logged) got, and whether the stack of a logged error names files of the source.
4. The CPU time of a sync and of a daily run in the dashboard, on the plan that the app is built for.
5. D1 set back with Time Travel, with two devices signed in.

## The references

Read them anew in each run, since they change; the installed tool, such as `cf`, decides what a command does.

- The project's documents: what the owner and the maintainer are told to do.
- **What can fail in a deploy, an update and a release** (parts 1, 2 and 7), and many questions of parts 3 to 5: [Reliable Product Launches at Scale](https://sre.google/sre-book/reliable-product-launches/), chapter 27 of Google's SRE book, chosen because its checklist asks of each step of a launch what fails there and what happens then.
- **Getting data back** (part 6), what the jobs delete (K44, K46, K47), failures found early (K49, K72) and two versions on the same data (K26): [Data Integrity](https://sre.google/sre-book/data-integrity/), chapter 26 of the same book, chosen because it goes by the ways in which data gets lost, and asks for the way back from each.
- **What the platform does** (K8, K13, K27, K29, K45, K49, K91, K93, K102, K103, and parts 4 and 5), from Cloudflare's own pages, chosen because Cloudflare sets the limits and prices and decides what can be brought back:
  - D1: [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/), [import and export](https://developers.cloudflare.com/d1/best-practices/import-export-data/), [errors](https://developers.cloudflare.com/d1/observability/debug-d1/), [limits](https://developers.cloudflare.com/d1/platform/limits/) and [pricing](https://developers.cloudflare.com/d1/platform/pricing/)
  - Workers: [limits](https://developers.cloudflare.com/workers/platform/limits/), [static assets](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/), [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/) and their [prices](https://developers.cloudflare.com/observability/pricing/), [source maps](https://developers.cloudflare.com/workers/observability/source-maps/), [Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/) and [rollbacks](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)
  - R2: [first steps](https://developers.cloudflare.com/r2/get-started/), [errors](https://developers.cloudflare.com/r2/api/error-codes/), [limits](https://developers.cloudflare.com/r2/platform/limits/) and [pricing](https://developers.cloudflare.com/r2/pricing/)
- **License notices** (part 8): the license texts of the packages themselves, since they say what is owed.
- **The criteria's own**, which no guide asks: K6, what K8 asks of any platform, K9 to K11, K43, K71, K73, K74, K79, K80, K112, K115 and K117.

No guide is followed as a whole: [left-out.md](left-out.md) says what the criteria leave out, and why.
