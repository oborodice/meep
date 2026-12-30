# Documents

Each item names what to look at and what is right. The items are Meep's own; each group names the part of [REVIEWING.md](../../docs/REVIEWING.md) or the document it comes from. [How to go through it](../skills/audit-docs/SKILL.md#how-to-go-through-it) says how a statement is settled, and [Running the steps](../skills/audit-docs/SKILL.md#running-the-steps) where a step may be tried.

## What each document states

From "Accurate" in [Docs and wording](../../docs/REVIEWING.md#docs-and-wording). Every statement about the app, the code, the settings or a tool holds today. The words after each document say what decides most of its statements.

- **W1**: README.md: what Meep is and does, what each linked document holds, the license.
- **W2**: INSTALL.md, Requirements and Deploy: the browsers against the build's targets and the features the code uses without a fallback; the Node.js version, the CLI, and what `npm run deploy` does, asks, prints and creates (`scripts/deploy.ts`, `cloudflare.config.ts`).
- **W3**: INSTALL.md, Configuration and External API: each setting, its default and every place it is used (`app.config.ts`, `vite/app-config.ts`, a search for its name); what happens when a secret is missing or changed; which characters each may hold, and that such a value reaches the Worker as written.
- **W4**: INSTALL.md, Maintenance: what an update does and when it stops (`scripts/update.ts`); how long a device stays signed in, and what changing a secret does (`worker/app/auth.ts`); each query against `worker/schema.ts`; what signing out, locking out, and a database set back or made anew leave on a device.
- **W5**: CONTRIBUTING.md: what each command does, what `npm ci` and the pre-commit hook do (`package.json`, `lefthook.yml`), what CI runs (`.github/workflows/`), the notes on the local D1, how the API reference is published.
- **W6**: DEPENDENCIES.md: where packages go, what `package-facts.ts` prints, `.npmrc`, `allowScripts`, the cooldown and what Dependabot covers, and the reason given for each package that is held back. Look whether that reason still holds at the installed versions.
- **W7**: `openapi.yml`: every `summary` and `description` against what `worker/v1/` does, for each answer, order, default and time it mentions. The text is written in the code, not in the file.
- **W8**: Comments that speak of another place: a file, a function, a document, a setting that must be changed together, a tool's behavior "at this version". Search `src/`, `sw/`, `shared/`, `worker/`, `vite/`, `scripts/`, `tests/`, `.agents/`, `.github/` and the files at the root for comments that name a file or a tool. What they say of it holds. Include the examples in `app.config.ts` and `.dev.vars.example`, which self-hosters copy.
- **W9**: CODE.md and TESTING.md: each convention names a file, helper, setting or warning that still works as told; the projects and file names of the tests are those of `vitest.config.ts`; each reason ("otherwise …", "since …") still holds.
- **W10**: ARCHITECTURE.md: what each folder holds; each "only", "never" and "one entry point", by searching for a second; each number; what the client does on each status (`shared/send.ts`); the channels, locks and `localStorage` keys.
- **W11**: UI.md: each color, size, class, component and established word is the one the app uses. For a rule that the app follows nowhere, the rule is the finding.

## Names and links

From "Accurate" and "Links".

- **W12**: Every link to another site opens, and leads to what the text says is there, at the version in use. Run [`external-links.ts`](../skills/audit-docs/SKILL.md#the-scripts), then read the page wherever a sentence relies on what it says.
- **W13**: Every file, function, constant, setting, flag, label of the app and message that a document names exists under that name. Go through what [`unknown-names.ts`](../skills/audit-docs/SKILL.md#the-scripts) lists, and settle each.
- **W14**: What a name stands for is still what the text says: for each function, helper and script that a document tells the reader to use, read it, and compare its arguments, its result and its limits.
- **W15**: Read the section that each link leads to: it still says what the link promises, and no more specific heading does.

## Steps

From "Accurate", for commands. Run them as [Running the steps](../skills/audit-docs/SKILL.md#running-the-steps) says.

- **W21**: Setting up works from an empty folder, in the order written: "Deploy" in INSTALL.md up to the deploy, and "Development" in CONTRIBUTING.md to the app in a browser. Nothing is needed that the text doesn't name before it.
- **W22**: Updating and releasing: follow INSTALL.md's "Updating" through `scripts/update.ts` for a clone at the latest release, and CONTRIBUTING.md's "Releasing" up to the push. Each file with the version in it is named, and what a release may ask beyond the command is where the reader is sent.
- **W23**: Every other command in `docs/`: run it, or compare its flags with the tool's `--help` at the installed version. It prints, makes or changes what the text says, and a comment after it is true.
- **W24**: Every command in the skills, the same way, in the order in which the skill reaches them and from the folder it says. What a later step uses, an earlier one has made.
- **W25**: Every example in the skills that is to be copied runs as it stands and shows what the text says it shows. Its code keeps the list [Code](../../docs/REVIEWING.md#code) as well.
- **W26**: A step that can fail or ask something says what the reader sees and does then: a question that waits for an answer, a wait of minutes, an error that is expected. Compare with the messages in the script's code.
- **W27**: Before a step that can't be undone (deleting, resetting, signing every device out, a name that can't be changed), the text says so, not after it.

## What is missing

From what "Where text goes" promises each reader.

- **W31**: For each setting in `app.config.ts` and `.dev.vars.example`, each script in `package.json` and `scripts/` that people are to run, each project in `vitest.config.ts` and each folder at the top of the repository, the document for that kind of thing covers it.
- **W32**: For each error with which `deploy.ts`, `update.ts`, the build's own checks and a missing secret stop a self-hoster, the message or INSTALL.md says what to do.
- **W33**: What breaks devices, production data or the promise of `/api/v1` when someone changes it, and can't be seen at that place, is a rule in AGENTS.md or `docs/`. Search the comments for warnings ("変えると", "消える", "合わせて変える") about things that a change elsewhere can break.

## How it reads

From the lists in [Docs and wording](../../docs/REVIEWING.md#docs-and-wording).

- **W34**: Compare each heading with what its section holds: nothing stands under a heading where its reader wouldn't look. Hold the sections of each document against "Flow", "Size" and "Titles" there, and its headings and tables against "Consistent".
- **W35**: Hold the text of each section against "Flow", "Length", "Wording" and "Lists" there, and each sentence against "Every sentence tells the reader something". `git grep -nE '^ +```' -- '*.md'` finds code blocks inside lists.

## Documents against each other

From "Consistent" and "Nothing repeated".

- **W41**: No two documents give different answers. Compare what more than one of them speaks of: the checks to run and when, who merges, what the hook and CI do, versions, what goes in an issue or a pull request, how long something is kept, what may be read or run.
- **W42**: Go through what [`repeated-text.ts`](../skills/audit-docs/SKILL.md#the-scripts) lists, then look for the same rule in other words: search for each hard rule, and for each rule of `docs/` that a skill or the criteria touch. A short reminder that links to the rule is fine; two texts that have to be changed together are not.
- **W43**: The same thing has the same name everywhere: in the documents, the skills, `openapi.yml` and, where it is shown, the app. Report a second name only where a reader would take it for another thing, or searching for one misses the other.
- **W44**: A rule says when it applies and what counts as following it. Take each rule that an agent has to decide by, and think of two agents who read it: if they would do different things, quote the words that allow both.
- **W45**: An exception stands with its rule, or is linked from there. Search the documents for "except", "exception", "unless" and "only when", and look at the rule each one bends.

## Where text goes

From [Where text goes](../../docs/REVIEWING.md#where-text-goes). The harm is that of a rule nobody finds, or of two that drift apart: name it for each finding.

- **W51**: Hold each line in `docs/` against the test that "Where text goes" sets for `docs/`, above all those that have already gone stale, and README.md against what it sets for that.
- **W52**: Each rule is in the document that its reader opens: compare the list in "Where text goes", AGENTS.md's list of documents, the opening sentences of each document and what stands in it.
- **W53**: The documents stand on their own. No sentence relies on an issue, a pull request, a conversation or a file that a clone doesn't have.
- **W54**: Nothing describes a plan as if it were there, or a past state as if it were the present: "now", "yet", "soon", "currently", "no longer", "for the time being", a date. Look at each and see whether it still holds.
- **W55**: README.md leads each reader (who uses, who installs, who writes a tool, who contributes) to their document, and nothing that they need first is only elsewhere.

## AGENTS.md

From "Where text goes" and AGENTS.md's own opening.

- **W61**: For each hard rule, name what breaks when it is ignored today, and which kinds of change can break it: one that matters for a single kind only belongs in that kind's document. Check each name, number and reason in it.
- **W63**: Every document that a change can call for has its one line, and the line names the kinds of change that the document covers. For each section of each document, see whether someone who makes such a change would be sent there.
- **W64**: It names nothing that only one tool has, as [ARCHITECTURE.md](../../docs/ARCHITECTURE.md#where-code-goes) asks, and the files of the tools (`CLAUDE.md`, `.claude/`) only point at the shared ones. Look at what in the skills works with one tool only, and whether another tool's agent is told what to do instead.
- **W65**: An agent that follows it with a skill meets no contradiction: who may commit, push, merge, open issues, start other agents, and what stays unread. Read it next to each skill's own bounds.

## The work-issue and review-pr skills

`.agents/skills/work-issue/` and `.agents/skills/review-pr/`. Look at both for each of these.

- **W71**: Each statement about its scripts is what they do: when they stop, what they print, what they lock and leave behind. Read each script next to every sentence that names it.
- **W72**: It states how the work proceeds, and links to `docs/` for the rules. Each link's section still holds what the step needs.
- **W73**: Every way through it reaches an end: new work, a follow-up, no change to the UI, a stop before building, a conflict, red CI. For review-pr: one part, all parts, no agents to start, a pull request from outside. In each, no step needs what this way skipped, and what was set up is taken down.
- **W74**: No fixed procedure is left to type by hand: the same commands in the same order, or a value to look up in the same way. [Scripts](../../docs/CODE.md#scripts) draws the line, and what has to be rewritten each time stays an example. This holds for the audit skills and `docs/` too.

## The audit skills

`.agents/skills/audit/` and each `audit-<viewpoint>/`. Look at every specialist for each of these, this one included.

- **W81**: What the entry says of the briefs, the reports, the scripts and the files of the specialists is so, and [common.md](../skills/audit/common.md) and the entry agree on who does what.
- **W82**: [running-the-app.md](../skills/audit/running-the-app.md) and each skill's own page about trying things out describe every function as it is in `scripts/`: its name, its arguments, what it returns, and the traps, which still exist.
- **W83**: Every place that the criteria name (a file, a table, a class, a screen, a label) exists, and holds what the item looks for there.
- **W84**: Every item can still be met or broken by the app. None asks for something that was removed or decided otherwise in `docs/`.
- **W85**: What the app has gained since the criteria were last changed is covered: take `git log --oneline <that commit>.. -- src sw shared worker public scripts .github` (`git log -1 --format=%h -- .agents/criteria/<viewpoint>.md` gives the commit), and for each new feature, screen, route, table, job or script name the items that look at it, or say that none does.
- **W86**: Each reason in `left-out.md` still holds: what isn't used is still not used, and what was left to another specialist is in that one's criteria. A rule of `docs/` is left out only for a reason that [Auditing the whole codebase](../../docs/REVIEWING.md#auditing-the-whole-codebase) allows. Take each point of the lists in REVIEWING.md too, and find the item that asks it, or the line that leaves it out.
- **W87**: The lines between the specialists meet. For each "belongs to", the other skill takes it. Nothing is claimed by two or refused by both.
- **W88**: No specialist states in its own folder what `common.md` or `running-the-app.md` says for all, or says it differently. A specialist's own rule for what is a finding is no looser than that of `common.md`.
- **W89**: Two agents would answer each item alike: it names what to look at and what is right. Quote the item that only asks whether something is good.
