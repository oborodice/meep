# Operations: Meep

What holds here beyond the [audit-operations](../skills/audit-operations/SKILL.md) skill, by its headings. The owner is a self-hoster, an entry is a memo, and the plan is Cloudflare's free one.

- The documentation for the owner is [INSTALL.md](../../docs/INSTALL.md). What the maintainer is told to do for a release is [Releasing](../../docs/MAINTAINING.md#releasing) in MAINTAINING.md.
- The project's own criteria are in [criteria/operations.md](criteria/operations.md), and [left-out.md](audit-operations/left-out.md) says what they leave out.

## Nothing reaches an account

The commands that deploy and update are `npm run deploy` and `npm run update`, and the rehearsal is [`rehearse.ts`](#the-scripts).

## When something is a finding

The large data is the large Meep, which the [criteria on performance](criteria/performance.md) describe at their top.

## What belongs to others

A lost request, and two devices, tabs or versions at work together, belong to `audit-sync`.

## The scripts

- **Rehearsing** (parts 1, 2 and 7) needs the release tags: first run `git fetch --tags`, in a shallow clone `git fetch --unshallow --tags`. Then `node .agents/project/audit-operations/scripts/rehearse.ts <folder> start <release>` clones the repository into an empty folder of yours, where the tag `next` stands for the last commit.
  - After that, `deploy` or `update <release>` in place of `start <release>` runs the real scripts of the release that is checked out there, and prints what Cloudflare would have got (without `package_dependencies`, the long list of packages), the commands that ran and what is left. `--fail`, `--fail-after`, `--skip` and `--answer-no` choose what goes wrong, as its `--help` says.
  - A deploy or an update that fails is a result, printed as `exit code`: the script itself then still exits with 0, and with 1 only when the rehearsal didn't come about.
  - The script keeps what is deployed and the tables between runs, so you can go on from a failed one. `<folder>/account.json` holds the names of the Workers, databases and buckets, the deployed commit, the number of deployments and what last changed the Worker, and `<folder>/account/` the tables. Delete both for an empty account; for one that isn't empty, write the file before the deploy, such as `{"databases": ["meep"]}`.
  - For a Worker or a database that is gone, take its name out of `account.json`. For the Worker, also set `deployed` to `null`; for the database, also delete its folder in `<folder>/account/`.
  - Delete the folders at the end: each holds a full `node_modules`.
  - `mise` and `cf` are stand-ins: `mise install` does nothing, `cf` works on a local database, and `cf deploy` sends to a made-up Cloudflare on this machine, [`made-up-api.ts`](audit-operations/scripts/made-up-api.ts). The real `cf` behind them is stopped when it would open a TCP connection to anywhere else. That covers Node.js, not other programs, UDP or DNS.
  - Most questions that `cf` asks are answered with Yes, unless you give `--answer-no`. What Cloudflare itself would refuse, such as a name, doesn't show. Nor does the question that `cf` asks about a Worker last changed in the dashboard. For what doesn't show, read what the installed `cf` does, or list it for a person.
  - The question about a Worker last updated through the API does show: write `"lastDeployedFrom": "api"` into `account.json`, then deploy with `--answer-no "cf deploy"`, since outside a terminal `cf` stops instead of asking. To go on as after a Yes, set it back to `"wrangler"` and deploy.
  - To try a migration or a script that doesn't exist, add it to `<folder>/clone`, commit and tag it there, check out the older release again, run `<folder>/bin/npm ci` there, as for K30 ([Part 2](#under-each-heading)), and update to your tag.
  - To try a proposal that runs another `cf` command, which the stand-in refuses, let `cf` in the worktree's [`stand-in.ts`](audit-operations/scripts/stand-in.ts) answer it, and undo that at the end.
  - The clone's `.dev.vars.production` is a copy of the example. Overwrite it with made-up values as an item needs; never put a real one there, since the secrets are printed.
  - When `cf` makes a call that `made-up-api.ts` doesn't know, as a new version may, the deploy fails and names the call. Add an answer for it to the worktree's copy, and list the call under "The skill" in the report.
- **Each failure in turn** (K2 to K4, K22 and K23): `node .agents/project/audit-operations/scripts/rehearse-each-failure.ts <folder> deploy`, or `update <release>`, does the deploy or the update once, then again for each command that ran: failing, looking failed after its work, or with No to whatever it asks. A command may ask nothing: see in the output whether it did. Each time it starts from the state that `<folder>` is in now, and afterwards runs the command once more from what is left.
  - It prints how each run ended, and keeps the whole output in `<folder>/runs/`: read there what the owner is told.
  - It takes about four minutes for a deploy and up to half an hour for an update, so run it where no time limit ends it, such as in the background.
  - It leaves `--skip` to you, since only you can say what really does that.
- **Releases** (parts 2 and 7): `node .agents/project/audit-operations/scripts/releases.ts` prints how each release is published, and what changed for an owner since the one before. Compare `migrations/`, `scripts/deploy.ts` and `scripts/update.ts` yourself. Without `gh`, or a sign-in for it, the script says so and prints the rest. In a clone that is still shallow, releases older than its history read `on main: NO`.
- **Licenses** (part 8): `node .agents/project/audit-operations/scripts/bundled-licenses.ts` builds the last commit and compares the packages in the output with `licenses.txt`.

### Under each heading

- **Part 1**: read `scripts/deploy.ts`, `scripts/secrets-file.ts`, `cloudflare.config.ts`, `vite/app-config.ts` and `.dev.vars.example`. For K2, use `--fail`, and for K3 `--fail-after`, `--skip` and `--answer-no`. For K13, the rehearsal prints what `cloudflare.config.ts` sends.
- **Part 2**: read `scripts/update.ts`, `migrations/`, and what `releases.ts` prints. For K22, compare the message with what `rehearse.ts` prints. For K26, try each pair with [`build-release.ts`](audit-operations/trying-out.md#an-old-worker-on-new-tables). For K30, install the older release's packages with `<folder>/bin/npm ci`: the plain `npm ci` would put the real `cf` in place of the stand-in.
- **Part 3**: read `worker/trash.ts` and `worker/image-cleanup.ts` too. The [temporary test](audit/running-the-app.md#what-a-job-or-a-request-uses) has an example.
- **Part 4**: for what follows a refusal, read `shared/send.ts`, `shared/api.ts` and `worker/validate.ts`. For K52, run `server-usage.ts` of [audit-performance](audit-performance.md#the-scripts). The 100 changes of a normal day (P57 in the [criteria on performance](criteria/performance.md)) come with 20 images, since the large Meep has one for every five memos.
- **Part 5**: read `worker/index.ts` and `worker/validate.ts`, and search for `console.` in `worker/`.
- **Part 7**: read what `releases.ts` prints.
- **Part 8**: read `vite/licenses.ts` and what `bundled-licenses.ts` prints.

## For a person

The separate Meep gets a `resourceName` such as `meep-audit`.
