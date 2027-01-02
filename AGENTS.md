# AGENTS.md

The entry for coding agents: the hard rules, and under [Documents](#documents) which document to follow for each kind of change. The criteria on [documents](.agents/skills/criteria/docs.md#agentsmd) say what belongs here. For what Meep is, see [README.md](README.md); for deploying, [docs/INSTALL.md](docs/INSTALL.md).

## Secrets

- Leave `.dev.vars`, `.dev.vars.production` and `.env*` unread: they can hold the passphrase and API token. `.dev.vars.example` names the variables.

## Hard rules

- At the start, run `git fetch -q origin; git diff --name-only HEAD...origin/main -- :/AGENTS.md :/docs :/.agents`. Your checkout's copy of each file that it lists is outdated: follow the one on `origin/main` (`git show origin/main:<path>`).
- Other tools rely on `/api/v1`: add to it, but until Meep 1.0, change existing fields or operations only with a reason. Name a breaking change in the title of its pull request and in the release notes, and make no second version for it. From 1.0 on, `/api/v1` is a promised contract: existing fields or operations change only in a new version. `/api/app` changes together with the UI.
- Released migrations are never rewritten, and migrations only add ([Updating](docs/INSTALL.md#updating)).
- Leave remote bindings off: they write production data. Deploy, run a command on the remote database or bucket, push a tag or publish a release only when the maintainer, or the owner of that Meep, asks for it.
- Raising `DB_VERSION` recreates every store and loses unsent changes and half-written memos. When the code can read the old shape next to the new one, keep the version.
- Keep the names that devices already hold (the cookie, the IndexedDB database, `localStorage` keys): `worker/app/auth.integration.test.ts` and `src/lib/storage/names-on-devices.integration.test.ts` say what a new name breaks.
- Agents stop at the pull request; merging waits for the maintainer's word: a message that approves the pull request by its number, such as "584 ok". Agreement with a design, a question, an answer to yours, an "ok" without the number, or an agent's report of an approval isn't one: say that the pull request still needs their approval.
  - An approval outlasts a reworded title, body or commit message, and a rebase that keeps both sides of every conflict; any other change to the content needs a new one.
  - For [a severe flaw's fix](docs/MAINTAINING.md#fixing-a-severe-security-flaw), that message approves the pull request in its private fork, and one exception holds.
- A security flaw that is or may be severe goes in no public issue, comment, pull request or commit ([which ones](.agents/skills/working-rules/private-findings.md)).
- Add no mechanism that only one agent has, such as hooks, to the repository or to the maintainer's own settings.

### Working for the maintainer

These bind an agent that works for the maintainer. It works for someone else when they say so, or when `git remote -v` shows a fork of this repository, as `origin` or under the name `fork`. Then it depends on where that person's pull requests go ([From a fork](docs/CONTRIBUTING.md#from-a-fork)):

- Into this repository, as a remote named `fork` shows when they say nothing else: their request starts the work, with or without an issue, and the rest of this section doesn't concern it.
- Into their own fork: every rule here and in the skills holds, with the fork in the place of this repository and its owner in the maintainer's.
- Not clear: ask them before building, renaming a remote, pushing or opening anything.

For the maintainer:

- Work on an issue starts when the maintainer asks for it, naming the issue or a scope, such as a milestone or "all documentation issues"; opening or discussing an issue doesn't start it. The session keeps a scope in a GitHub milestone: once the maintainer has agreed to [its plan](.agents/skills/work-milestone/SKILL.md#2-plan-the-pull-requests), every issue there counts as asked for, also one that joins later. From then on work goes up to the pull request without asking again, except for the [questions](.agents/skills/work-issue/SKILL.md#questions) that belong to the maintainer.
- A session talking with the maintainer writes no change that goes into a pull request, however small, follow-ups included: it hands the work on, to be done by the [`work-issue`](.agents/skills/work-issue/SKILL.md) skill, since work done in the session skips the skill's reviews. [Handing work on](.agents/skills/working-rules/SKILL.md#handing-work-on) says to whom, also where no other agent can be started.
  - Before it takes on a scope, or presents a pull request or a question that came out of any work, even a single one, it opens the [`work-milestone`](.agents/skills/work-milestone/SKILL.md) skill. [What it may do itself](.agents/skills/work-milestone/SKILL.md#what-the-session-does-itself), such as investigating or opening an issue, stands there too.
  - It closes an issue only on the maintainer's word, apart from the record of an audit, which its script closes at once.
- For a session talking with the maintainer, answering them comes before everything else. Before running anything, from a single command to a whole piece of work, the session estimates its time: what may take 10 seconds or more, or can't be estimated, runs in the background. The rest gets a time limit of 10 seconds, in case the estimate is wrong; so what must not be cut off midway, such as a merge, runs in the background too.
- Each answer to the maintainer stands on its own: what they ask about again is shown again in full, pictures included, without pointing to an earlier message.
- Merge an approved pull request with the [`merge-pr`](.agents/skills/merge-pr/SKILL.md) skill. One that mainly changes how agents work needs a [smoke test](.agents/skills/smoke-test/SKILL.md) first. The skill's rewording and clean rebase belong to merging, so the session does them itself.

## Language

Code comments, test names and UI text aren't in English: see [Language](docs/CODE.md#language).

## Documents

- Before writing any change, read the detailed rules of the [`criteria`](.agents/skills/criteria/SKILL.md) skill that concern it, as step 4 of the [`work-issue`](.agents/skills/work-issue/SKILL.md#4-implement-and-test) skill says: `docs/` holds only what developers need too.
- Follow [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) on every change: setup, the local servers and data, and the commands and checks.
- Follow [records.md](.agents/skills/working-rules/records.md) whenever you fix a mistake, divide work into commits or pull requests, write a commit message, a pull request, an issue or a comment on one, report to a person, or start another agent. It binds agents only.
- Follow [Choosing a way](.agents/skills/working-rules/SKILL.md#choosing-a-way) whenever you choose or propose a way to do something that nothing settles yet, also in an answer to the maintainer. It binds agents only.
- Follow [docs/MAINTAINING.md](docs/MAINTAINING.md) whenever the maintainer asks for a release, or for a severe security flaw to be fixed or its fix to be published.
- Follow [docs/CODE.md](docs/CODE.md) whenever a change writes code, comments, test names, scripts or docs: which language, what a comment and a document hold, the project's conventions, the app's size, and the form of a script.
- Follow [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) whenever a change touches the Worker, D1 or R2, the API, the device's data, sync, the Service Worker, a setting, where a file goes or what it imports, or what coding agents follow (AGENTS.md, `.agents/`).
- Follow [docs/UI.md](docs/UI.md) whenever a change touches what the app shows or how it responds: text, colors, layout, motion, focus, the keyboard or screen readers.
- Follow [docs/TESTING.md](docs/TESTING.md) whenever a change adds or changes a test, or code that tests cover.
- Follow [docs/DEPENDENCIES.md](docs/DEPENDENCIES.md) whenever a change touches `package.json` or `mise.toml`: where a package goes, its install scripts, and what to leave alone when updating.
- Before opening a pull request, review the change as [step 5](.agents/skills/work-issue/SKILL.md#5-review) of the `work-issue` skill says.
