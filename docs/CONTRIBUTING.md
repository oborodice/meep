# Contributing

This guide is for working on Meep's code. You need [mise](https://mise.jdx.dev), as in [INSTALL.md](INSTALL.md#requirements), and git 2.38 or later, but no Cloudflare account: the dev server runs D1 and R2 locally.

The project's rules, for people and coding agents alike, are in `docs/`. [AGENTS.md](../AGENTS.md) holds the few that break things when missed, and its [list of documents](../AGENTS.md#documents) says which one each kind of change calls for. Whoever makes a change by hand needs nothing beyond these.

To have a coding agent take an issue to a pull request, or fix a problem that has no issue, use the [`work-issue`](../.agents/skills/work-issue/SKILL.md) skill. The maintainer works through several issues with [`work-milestone`](../.agents/skills/work-milestone/SKILL.md), which nobody else needs. To have one review a pull request that it didn't write, use the [`review-pr`](../.agents/skills/review-pr/SKILL.md) skill. To have agents look for problems in the whole codebase, start the [`audit`](../.agents/skills/audit/SKILL.md) skill.

After a change to how agents work, such as to a skill or AGENTS.md, have agents try it by the [`smoke-test`](../.agents/skills/smoke-test/SKILL.md) skill before you ask the maintainer to review it, and put the result on the pull request.

## Development

To run Meep locally:

```console
$ git clone https://github.com/oborodice/meep.git
$ cd meep
$ mise install
$ npm ci
$ npx playwright install --only-shell chromium   # the browser for the tests
$ cp .dev.vars.example .dev.vars                 # then set PASSPHRASE and API_TOKEN in it
$ npm run db:migrate                             # creates the tables in the local D1 database: answer Yes when it asks
$ npm run dev                                    # http://localhost:5173
```

`npm ci` also sets up a pre-commit hook that formats and lints the staged files and runs the type checks (Lefthook).

The browser tests also need a Japanese font, since they measure text. A plain Ubuntu has none, so widths differ there and tests fail: `sudo apt-get install fonts-ipafont-gothic` installs the one that CI uses.

The tests of the skills' scripts run `jq`, which `mise install` doesn't bring.

An update of Playwright can need a newer Chromium. When the tests say that it is missing, run `npx playwright install --only-shell chromium` again: the shorter command that their error names downloads Firefox and WebKit too.

The dev server doesn't run the service worker, so PWA features (install, offline start, Background Sync) don't work there. To try them, run:

```console
$ npm run preview   # builds, then serves at http://localhost:4173
```

The dev server reads [`app.config.local.ts`](INSTALL.md#settings-appconfiglocalts) and the `define`s in `vite.config.ts` when it starts, so restart it after changing your settings or adding a `define`.

Restarting `npm run dev` makes open tabs outdated: they show 「新しいバージョンがあります」 and stop syncing until you press 「更新する」.

Several checkouts, such as git worktrees, can run at the same time: each has its own local data, and a server whose port is taken moves to the next one. In one browser they share the sign-in cookie, though, so signing in to one signs you out of the other. A browser also keeps what it stored for a port, so a checkout on a port that another one used before shows the other's memos and misses its own. Open the second checkout in a private window.

To start over with an empty local database:

1. Stop the dev server.
2. Run `npm run db:reset`. It deletes all the local data for good, the images too, and then runs `db:migrate`, which asks as before.
3. Start the server.
4. Clear the browser's site data, since its `seq` is ahead of the new database.

To run SQL in the local D1, use its ID from `cloudflare.config.ts`:

```console
$ npx cf d1 raw 00000000-0000-4000-8000-000000000001 --local --sql "SELECT * FROM counters"
```

In that database:

- When emptying its tables, keep the `counters` row.
- Add test memos with `PATCH`, not hand-written `INSERT`s, whose `seq` collides.
- Delete test devices only with `user_agent LIKE '%HeadlessChrome%'` or `'curl/%'`; a version match also signs out the real browser.

## Tests and checks

The pre-commit hook runs the formatting, lint and type checks, and three more when their files are staged:

- `npm run db:check` (the migrations match the schema) for `worker/schema.ts` and `migrations/`
- `npm run openapi:lint` (the API spec is valid) for `openapi.yml`
- `actionlint` for a workflow

Your changes reach `main` through a pull request, which the maintainer merges. Run the tests yourself before opening one; CI runs everything:

```console
$ npm test   # unit, integration and browser tests (Vitest)
```

## From a fork

When you change Meep only for yourself, your pull requests stay in your fork. Work in a clone whose `origin` is the fork, rename nothing, and add no remote named `fork`. The rules then hold with your fork in the place of this repository, and with you in the maintainer's.

To send a change here without write access, push to a fork of this repository. The scripts of the skills expect the remote `origin` to be this repository and the remote `fork` to be yours ([work-issue](../.agents/skills/work-issue/SKILL.md#the-remotes) says so too, for other projects: change both together). In a clone of this repository, one command of the [GitHub CLI](https://cli.github.com) makes the fork and adds it; or make it on GitHub and run `git remote add fork <its address>`:

```console
$ gh repo fork --remote --remote-name fork
```

In a clone of your fork, rename its remote:

```console
$ git remote rename origin fork
$ git remote add origin https://github.com/oborodice/meep.git
$ git fetch origin
```

Either way, see which repository `gh` takes. With an `upstream` remote, which `gh repo clone` adds for a fork, it takes this one or, in a terminal, asks:

```console
$ gh api 'repos/{owner}/{repo}' --jq .full_name   # your fork when you change Meep for yourself, else oborodice/meep
$ gh repo set-default <owner>/<name>              # when it names the other one
```

An address with an earlier owner of this repository is no fork: `gh api repos/<owner>/<name> --jq .full_name` answers `oborodice/meep` for it.

## Security flaws

Report a security flaw as [SECURITY.md](../SECURITY.md) says, not in a public issue. A severe one, which a stranger could do great harm with over the network, goes in no public comment, pull request or commit either: people who run Meep need the fix first, and [Fixing a severe security flaw](MAINTAINING.md#fixing-a-severe-security-flaw) says how it is made. An agent goes by [Private findings](../.agents/skills/working-rules/private-findings.md) instead, which draws the exact line.

## API spec

[`openapi.yml`](../openapi.yml) is generated from the API's code in `worker/v1/`, and `npm test` fails while it is out of date. After changing the API, regenerate it:

```console
$ npm run openapi
```

When `openapi.yml` changes on `main`, it is published as the [API reference](https://oborodice.github.io/meep/). To preview that page, build it locally into `.api-docs/index.html` (ignored by git):

```console
$ npm run openapi:docs
```
