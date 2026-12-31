# Contributing

This guide is for working on Meep's code. You need [mise](https://mise.jdx.dev), as in [INSTALL.md](INSTALL.md#requirements), and git 2.38 or later, but no Cloudflare account: the dev server runs D1 and R2 locally.

The project's rules, for people and coding agents alike, are in `docs/`. [AGENTS.md](../AGENTS.md) holds the few that break things when missed, and its [list of documents](../AGENTS.md#documents) says which one each kind of change calls for.

To have a coding agent take an issue to a pull request, use the [`work-issue`](../.agents/skills/work-issue/SKILL.md) skill. To have one review a pull request that it didn't write, use the [`review-pr`](../.agents/skills/review-pr/SKILL.md) skill. To have agents look for problems in the whole codebase, start the [`audit`](../.agents/skills/audit/SKILL.md) skill.

## Development

To run Meep locally:

```console
$ git clone https://github.com/oborodice/meep.git
$ cd meep
$ mise install
$ npm ci
$ npx playwright install --only-shell chromium   # the browser for the tests
$ cp .dev.vars.example .dev.vars                 # then set PASSPHRASE and API_TOKEN in it
$ npm run db:migrate                             # creates the tables in the local D1 database
$ npm run dev                                    # http://localhost:5173
```

`npm ci` also sets up a pre-commit hook that formats and lints the staged files and runs the type checks (Lefthook).

An update of Playwright can need a newer Chromium. When the tests say that it is missing, run `npx playwright install --only-shell chromium` again: the shorter command that their error names downloads Firefox and WebKit too.

The dev server doesn't run the service worker, so PWA features (install, offline start, Background Sync) don't work there. To try them, run:

```console
$ npm run preview   # builds, then serves at http://localhost:4173
```

The dev server reads [`app.config.local.ts`](INSTALL.md#settings-appconfiglocalts) and the `define`s in `vite.config.ts` when it starts, so restart it after changing your settings or adding a `define`.

Restarting `npm run dev` makes open tabs outdated: they show 「新しいバージョンがあります」 and stop syncing until you press 「更新する」.

Several checkouts, such as git worktrees, can run at the same time: each has its own local data, and a server whose port is taken moves to the next one. In one browser they share the sign-in cookie, though, so signing in to one signs you out of the other. A browser also keeps what it stored for a port, so a checkout on a port that another one used before shows the other's memos and misses its own. Open the second checkout in a private window.

To run SQL in the local D1, use its ID from `cloudflare.config.ts`:

```console
$ npx cf d1 raw 00000000-0000-4000-8000-000000000001 --local --sql "SELECT * FROM counters"
```

In that database:

- After recreating it, also clear the browser's site data, since its `seq` is ahead of the new database.
- When emptying its tables, keep the `counters` row.
- Add test memos with `PATCH`, not hand-written `INSERT`s, whose `seq` collides.
- Delete test devices only with `user_agent LIKE '%HeadlessChrome%'` or `'curl/%'`; a version match also signs out the real browser.

## Tests and checks

The pre-commit hook runs the formatting, lint and type checks, and three more when their files are staged:

- `npm run db:check` (the migrations match the schema) for `worker/schema.ts` and `migrations/`
- `npm run openapi:lint` (the API spec is valid) for `openapi.yml`
- `actionlint` for a workflow

Run the tests yourself before opening a pull request; CI runs everything:

```console
$ npm test   # unit, integration and browser tests (Vitest)
```

## Commits, pull requests and issues

- One meaning per commit. Every commit passes `npm run check`, `npm run lint` and `npm run format:check` (the pre-commit hook runs them); the tests pass for the pull request as a whole.
- Formatting-only changes go in their own commit. Tests of different levels (unit, integration) or features go in separate commits; a commit that adds a tool carries one test that shows its setup works.
- A bug found by a test is fixed in its own commit, together with the test that shows it.
- Before fixing a mistake that can stand in several places, say in one sentence what goes wrong, as widely as it holds. To get there, go through the details of the reported case, such as where it was seen, what was in use and what was damaged. Leave out each one without which something still goes wrong, even if less badly. Then search for every place that the sentence fits, and fix them in the same pull request, or open an issue for those that would outgrow it or need a decision of their own. Under "Checked", the body gives the sentence and the places looked at, with the reason for each that stays as it is because a fix there isn't [worth the code](CODE.md#worth-the-code). A typo or a wrong value in one place needs none of this.
- Commit messages are one English subject line that says what changed; only the attribution lines that a tool asks for may follow it. They stand on their own: point only at files in the repository.
- One purpose per pull request. Once merged it is complete by itself, with its tests and documents. A refactoring goes in a pull request of its own, before the change that needs it; for a small cleanup nearby, or the same mistake fixed elsewhere, a commit of its own is enough. Small issues share a pull request when they touch the same place and one decision settles them all.
- When a pull request would pass about 1,000 changed lines, tests included, move the parts that are useful alone, such as moved code or a script, to pull requests of their own that come first: the larger the diff, the less thoroughly it gets reviewed. When no part is, say so in the body.
- The pull request body follows the [template](../.github/pull_request_template.md). GitHub offers it on the web page and in `gh pr create`, but `--body` and `--body-file` leave it out: copy it for those. An item of the issue that is left out as not [worth the code](CODE.md#worth-the-code) counts as left until the maintainer agrees to leave it out: until then, the body begins with "Part of" instead of "Closes".
- A pull request gets one label by the rule for issues below. It goes by all that the pull request changes, not by the labels of the issues that it closes. One by a person or by Dependabot may go without.
- When a branch conflicts with `main`, rebase it onto `origin/main` and keep both sides' behavior and rules. Then run the tests of every file the conflict touched and of the files that import them, and the pre-commit hook's checks, which a rebase skips. Update the measurements in the pull request body that the conflict changed.
- An issue holds work not done yet, standing on its own: what is wrong, where, how often it occurs and what it does then, how it was found, and a proposal. It has one label, the first that fits: `documentation` for a change only to documents (README, SECURITY.md, `docs/`, AGENTS.md, the text of the skills and the criteria), `bug` for something broken, `enhancement` for anything else. On GitHub's page, [forms](../.github/ISSUE_TEMPLATE) for a bug and a proposal ask for most of this and set the label; for a change only to documents, change the label by hand. `gh issue create --body` doesn't use them: pass `--label` too.
- One problem per issue: what can be fixed separately gets its own. Very small findings in the same place may share one, as a checklist, when a single pull request will fix them all. The proposals of an audit to take code out share one too, as a list that asks the maintainer about each. When the work is clearly too large for one pull request, write an issue for each part and a parent issue that lists them.
- An issue comment holds what a later reader of the issue needs: decisions, measurements, surprises, and what was deferred.
- Report a security flaw as [SECURITY.md](../SECURITY.md) says, not in a public issue. A severe one, which a stranger could do great harm with over the network, goes in no public comment, pull request or commit either: people who run Meep need the fix first, and [Fixing a severe security flaw](#fixing-a-severe-security-flaw) says how it is made. An agent puts one that is or may be severe in a draft advisory for the maintainer, and opens an issue for any other; [Private findings](../.agents/skills/audit/common.md#private-findings) draws the exact line and says how.

## Merging

Changes reach `main` through a pull request and are merged with a merge commit. One that mainly changes how agents work needs a [smoke test](REVIEWING.md#smoke-testing-how-agents-work) first. The maintainer merges, or an agent session on the maintainer's word; Dependabot's patch and minor updates merge by themselves once CI passes.

An approval and a passed CI say how things stood when they were given. So right before merging, check that they still hold:

- **The head is what was approved**, apart from what [the approval outlasts](../AGENTS.md#hard-rules).
- **Merging closes only the issues that it finishes.** GitHub closes every issue that the body names after a word such as "close" or "fix", even in "Close #1 when both are merged". `gh pr view <pr> --json closingIssuesReferences` lists them, but not those that a commit message names in the same way. Reword what would close another issue.
- **CI passed together with the present `main`.** Two changes can break each other without a conflict, and GitHub also accepts a result from before `main` moved. When it has moved since that run began, rebase the branch onto `origin/main`, push it and wait for CI: a rerun would test the old state again.

Whoever merges does the rewording and the rebase, also an agent session. When the rebase conflicts or CI fails after it, the session leaves the fix to a separate agent.

Then merge with `gh pr merge <pr> --merge --match-head-commit <full commit>`, which refuses when something was pushed after these checks.

Where `gh` may use only GitHub's REST API, such as in a cloud session, both `gh pr` commands fail. There, look for the closing words with `gh api repos/{owner}/{repo}/pulls/<pr> --jq .body | grep -iE '(close[sd]?|fix(e[sd])?|resolve[sd]?):?[[:space:]]+[^ ]*[0-9]'`, which leaves out an issue linked by hand on GitHub's page, and merge with `gh api -X PUT repos/{owner}/{repo}/pulls/<pr>/merge -f merge_method=merge -f sha=<full commit>`, which refuses in the same case.

After each merge while pull requests are open, an automatic one included, run `node scripts/pr-conflicts.ts` to find those that now conflict with `main`.

## Releasing

Releases are numbered by [semantic versioning](https://semver.org). Before 1.0, a release may ask self-hosters to do more than the usual [update steps](INSTALL.md#updating), such as resetting a device's data, and may [break `/api/v1`](../AGENTS.md#hard-rules). When one does, say so in its release notes.

Dependabot's patch and minor updates reach `main` without anyone reading them. So first read what changed since the last release:

```console
$ git fetch origin --tags
$ git log --author=dependabot v0.1.0..origin/main   # the updates, with links to release notes and commits
$ packages() { git show "$1:package-lock.json" | grep '"resolved"' | sort -u; }
$ comm -13 <(packages v0.1.0) <(packages origin/main)   # every package version that the last release didn't have
```

Open the links of each update, and look through the list for what came along with them. Don't release until you can explain each of these, which can mean that someone took a package over:

- a version without a release or tag in the package's repository, when its earlier versions have one
- commits that don't fit the release notes
- a package that the last release didn't have in any version, when the update that brought it doesn't say what it is for

Raise the version in a pull request:

```console
$ npm version 0.2.0 --no-git-tag-version   # changes the files only; the tag comes after merging
```

In the same pull request, change the release that [INSTALL.md](INSTALL.md#deploy) checks out to the new one. If updates have merged since you read them, read those too. Then merge it.

Right after the merge, tag the merged `main` and publish the release: until then, INSTALL.md names a tag that doesn't exist. Neither step can be taken back: the repository's settings keep a pushed release tag from being moved or deleted, and the files of a published release from being changed. So a mistake gets the next version number. A published release's title and notes can still be edited.

The notes list the pull requests merged since the previous release, sorted by [their labels](#commits-pull-requests-and-issues) as `.github/release.yml` says:

```console
$ git switch main && git pull
$ git tag v0.2.0
$ git push origin v0.2.0
$ gh release create v0.2.0 --generate-notes
```

When a release turns out to be faulty, say so at the top of the notes of the release that fixes it: owners who already run the faulty one hear only of new releases.

## Fixing a severe security flaw

A branch or a pull request here shows the flaw to everyone. So the fix is made and approved in the [temporary private fork](https://docs.github.com/en/code-security/tutorials/fix-reported-vulnerabilities/collaborate-in-a-fork) of a draft security advisory, and comes here only right before its release:

1. The draft is made when the flaw is found: by the maintainer, by an agent as [Private findings](../.agents/skills/audit/common.md#private-findings) says, or from a private report that the maintainer accepts. The maintainer then decides whether to keep it, close it, have it opened as an issue or have it fixed.
2. The fix, its test and the raised version ([Releasing](#releasing)) go in one pull request in the fork. Whoever reviews it on GitHub has to be a collaborator on the advisory.
3. CI doesn't run in the fork. Whoever writes the fix fetches this repository's whole history and tags, runs the commands of the jobs `static` and `test` in [`ci.yml`](../.github/workflows/ci.yml) (the check for leftover fixup commits works only in CI), and names the results in the pull request.
4. The pull request waits in the fork until the maintainer says when to publish it. Then the branch is moved onto the present `main`, the updates that merged since are read ([Releasing](#releasing)), step 3 is repeated, and the same branch goes into an ordinary pull request here, which is merged once CI passes. From that push on, the flaw can be seen: that is why nothing is pushed here earlier, and why steps 4 to 6 follow each other without a pause. The title, the body and the commit messages say what the change does, not how to use the flaw.
5. Right after the merge, tag and publish the release, with a line at the top of its notes that it fixes a severe security flaw.
6. Once the release is out, the advisory's text is rewritten for people who run Meep: what is affected, how bad it is and what to update to, without the steps to repeat the flaw. With that text, the affected versions and the fixed one, it is published. This deletes the fork, whose pull request is never merged.

Once the maintainer asks for the fix, an agent starts the fork and does steps 2 and 3 by the [`work-issue`](../.agents/skills/work-issue/SKILL.md) skill, without asking again. Then it waits. One message from the maintainer that approves the fork's pull request and says to publish it covers steps 4 to 6: a `work-issue` agent does step 4 until CI passes, and the session that talks with the maintainer merges and does the rest. As with [any approval](../AGENTS.md#hard-rules), a change of the content needs a new one, except a fix that CI needs once the branch is pushed here and that leaves the meaning as it is: the agent makes it at once, and the maintainer is told. What differs from the skill:

- The text of the draft takes the place of the issue.
- Until step 4, nothing about this work goes in this repository or another public place. The name of the branch doesn't hint at the flaw, and other problems that the agent finds go in its report instead of issues.
- `setup-worktree.ts` makes the branch with `--private` added. `publish.ts`, which pushes here, then stops until it is run with `--make-public`: in step 4, on every run. For the fork, the agent runs `squash.ts` once more, which moves the branch onto the present `main`, then the commands of step 3, pushes and opens the pull request with the commands below, and unlocks the worktree.
- Until step 4, every `gh pr` command takes `-R <fork>`, or it acts on this repository. If GitHub refuses to open the pull request that way, the maintainer opens it on the advisory's page.
- What a review finds about the flaw itself is fixed on the branch, also when it is private.
- For a follow-up, `read-record.ts` and `setup-worktree.ts` don't know the fork: the agent reads the pull request with `gh pr view <pr> -R <fork>`, once without and once with `--comments`, and the comments on its lines with `gh api --paginate repos/<fork>/pulls/<pr>/comments`, locks the worktree that is there with `git worktree lock <path>`, and goes on in it.

```console
$ gh api repos/oborodice/meep/security-advisories/<GHSA ID> --jq '.summary, .description, .private_fork.full_name'   # the draft, and its fork if it has one
$ gh api -X POST repos/oborodice/meep/security-advisories/<GHSA ID>/forks --jq .full_name   # starts the fork, which is ready within 5 minutes
$ git push https://github.com/<fork>.git origin/main:main   # each time before the next one, or the pull request shows what merged here since
$ git push https://github.com/<fork>.git <branch>   # in a follow-up, with --force-with-lease=<branch>:<commit pushed last>
$ gh pr create -R <fork> --base main --head <branch> --title '<title>' --body-file <file>
```

The advisory in step 6:

```console
$ gh api -X PATCH repos/oborodice/meep/security-advisories/<GHSA ID> -f summary='<one line>' -F description=@<file with the new text> -f 'vulnerabilities[][package][ecosystem]=other' -f 'vulnerabilities[][vulnerable_version_range]=<such as < 0.3.0>' -f 'vulnerabilities[][patched_versions]=<version>' -f state=published --jq .state
```

## API spec

[`openapi.yml`](../openapi.yml) is generated from the API's code in `worker/v1/`, and `npm test` fails while it is out of date. After changing the API, regenerate it:

```console
$ npm run openapi
```

When `openapi.yml` changes on `main`, it is published as the [API reference](https://oborodice.github.io/meep/). To preview that page, build it locally into `.api-docs/index.html` (ignored by git):

```console
$ npm run openapi:docs
```
