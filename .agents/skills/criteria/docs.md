# Documents

Each item names what is right. Each group names the part of [REVIEWING.md](../../../docs/REVIEWING.md) or the document it comes from.

## What each document states

From "Accurate" in [Docs and wording](../../../docs/REVIEWING.md#docs-and-wording). Every statement about the app, the code, the settings or a tool holds today. The words after each document say what decides most of its statements.

- **W1**: [audit: the list Docs and wording] README.md: what the app is and does, what each linked document holds, the license.
- **W6**: [audit: the list Docs and wording] The document on the packages: the reason given for each package that is held back still holds at the installed versions.
- **W7**: The description of an API: every summary and description in it against what the code does, for each answer, order, default and time it mentions.
- **W8**: [audit: the list Docs and wording] Comments that speak of another place: a file, a function, a document, a setting that must be changed together, a tool's behavior "at this version". What they say of it holds.
- **W9**: [audit: the list Docs and wording] The documents on code and tests: each convention names a file, helper, setting or warning that still works as told; each reason ("otherwise …", "since …") still holds.
- **W10**: [audit: the list Docs and wording] The document on the architecture: what each folder holds; each "only", "never" and "one entry point", by searching for a second; each number.
- **W11**: [audit: the list Docs and wording] The document on the UI: each color, size, class, component and established word is the one the app uses. For a rule that the app follows nowhere, the rule is the finding.

## Names and links

From "Accurate" and "Links".

- **W12**: [audit: the list Docs and wording] Every link to another site opens, and leads to what the text says is there, at the version in use.
- **W13**: [audit: the list Docs and wording] Every file, function, constant, setting, flag, label of the app and message that a document names exists under that name.
- **W14**: [audit: the list Docs and wording] What a name stands for is still what the text says: for each function, helper and script that a document tells the reader to use, read it, and compare its arguments, its result and its limits.
- **W15**: [audit: the list Docs and wording] Read the section that each link leads to: it still says what the link promises, and no more specific heading does.

## Steps

From "Accurate", for commands.

- **W21**: Setting up works from an empty folder, in the order written, both for running the app and for developing it. Nothing is needed that the text doesn't name before it.
- **W22**: Updating and releasing: follow the steps for an update of a clone at the latest release, and those for a release up to the push. Each file with the version in it is named, and what a release may ask beyond the command is where the reader is sent.
- **W23**: [audit: the list Docs and wording] Every other command in `docs/`: run it, or compare its flags with the tool's `--help` at the installed version. It prints, makes or changes what the text says, and a comment after it is true.
- **W24**: Every command in the skills, the same way, in the order in which the skill reaches them and from the folder it says. What a later step uses, an earlier one has made.
- **W25**: [audit: the list Docs and wording] Every example in the skills that is to be copied runs as it stands and shows what the text says it shows.
- **W26**: A step that can fail or ask something says what the reader sees and does then: a question that waits for an answer, a wait of minutes, an error that is expected. Compare with the messages in the script's code.
- **W27**: Before a step that can't be undone (deleting, resetting, signing every device out, a name that can't be changed), the text says so, not after it.

## What is missing

From what "Where text goes" promises each reader.

- **W31**: For each setting, each script that people are to run and each folder at the top of the repository, the document for that kind of thing covers it.
- **W32**: For each error that stops someone who installs or updates the app, the message or the document on installing says what to do.
- **W33**: What breaks devices, production data or the promise of a public API when someone changes it, and can't be seen at that place, is a rule in AGENTS.md or `docs/`. Search the comments for warnings about things that a change elsewhere can break.

## How it reads

From the lists in [Docs and wording](../../../docs/REVIEWING.md#docs-and-wording).

- **W34**: [audit: the list Docs and wording] Compare each heading with what its section holds: nothing stands under a heading where its reader wouldn't look.

## Documents against each other

From "Consistent" and "Nothing repeated".

- **W41**: [audit: the list Docs and wording] No two documents give different answers. Compare what more than one of them speaks of: the checks to run and when, who merges, what the hook and CI do, versions, what goes in an issue or a pull request, how long something is kept, what may be read or run.
- **W42**: No rule stands in two places, also in other words: neither a hard rule nor a rule of `docs/` that a skill or the criteria touch. A short reminder that links to the rule is fine; two texts that have to be changed together are not.
- **W43**: [audit: the list Docs and wording] The same thing has the same name everywhere: in the documents, the skills, the description of the API and, where it is shown, the app. Report a second name only where a reader would take it for another thing, or searching for one misses the other.
- **W44**: A rule says when it applies and what counts as following it. Take each rule that an agent has to decide by, and think of two agents who read it: if they would do different things, quote the words that allow both.
- **W45**: An exception stands with its rule, or is linked from there. Search the documents for "except", "exception", "unless" and "only when", and look at the rule each one bends.

## Where text goes

From [Where text goes](../../../docs/REVIEWING.md#where-text-goes). The harm is that of a rule nobody finds, or of two that drift apart: name it for each finding.

- **W52**: [audit: the list Docs and wording] Each rule is in the document that its reader opens: compare AGENTS.md's list of documents, the opening sentences of each document and what stands in it.
- **W53**: The documents stand on their own. No sentence relies on an issue, a pull request, a conversation or a file that a clone doesn't have.
- **W54**: Nothing describes a plan as if it were there, or a past state as if it were the present: "now", "yet", "soon", "currently", "no longer", "for the time being", a date. Look at each and see whether it still holds.
- **W55**: README.md leads each reader (who uses, who installs, who writes a tool, who contributes) to their document, and nothing that they need first is only elsewhere.
- **W56**: Each rule for what the code, the text or the app has to be stands in `docs/` or in the criteria, where whoever writes, reviews and audits reads it. Apart from the rules for commits, pull requests, issues and the language of what agents write in working-rules' `records.md`, no section of another skill holds one, nor does a line added to such a section, and the reason in each `[audit: …]` holds: a change can't show whether the item holds, or what the reason names asks the same.

## AGENTS.md

From "Where text goes" and AGENTS.md's own opening.

- **W61**: Each hard rule breaks something when it is ignored today, and more than one kind of change can break it: one that matters for a single kind only belongs in that kind's document. Each name, number and reason in it is right.
- **W63**: Every document that a change can call for has its one line, and the line names the kinds of change that the document covers. For each section of each document, see whether someone who makes such a change would be sent there.
- **W64**: It names nothing that only one tool has, as [ARCHITECTURE.md](../../../docs/ARCHITECTURE.md#where-code-goes) asks, and the files of the tools (`CLAUDE.md`, `.claude/`) only point at the shared ones. Look at what in the skills works with one tool only, and whether another tool's agent is told what to do instead.
- **W65**: An agent that follows it with a skill meets no contradiction: who may commit, push, merge, open issues, start other agents, and what stays unread. Read it next to each skill's own bounds.

## The work-issue, review-pr and merge-pr skills

`.agents/skills/work-issue/`, `.agents/skills/review-pr/` and `.agents/skills/merge-pr/`. Look at all three for each of these. The one on procedures typed by hand also holds for the audit skills and `docs/`.

- **W71**: Each statement about its scripts is what they do: when they stop, what they print, what they lock and leave behind. Read each script next to every sentence that names it.
- **W72**: [audit: the list Docs and wording] It states how the work proceeds, and links to working-rules' `records.md` for the rules for commits, pull requests, issues and the language of what agents write, and to `docs/` for the others. Each link's section still holds what the step needs.
- **W73**: Every way through it reaches an end: new work, a follow-up, no change to the UI, a stop before building, a conflict, red CI. For review-pr: one part, all parts, no agents to start, a pull request from outside. For merge-pr: no approval, a pull request that was merged another way, and each result of its script. In each, no step needs what this way skipped, and what was set up is taken down.
- **W74**: No fixed procedure is left to type by hand: the same commands in the same order, or a value to look up in the same way. What everyone uses unchanged is a script, as [Scripts](../../../docs/CODE.md#scripts) says; what has to be rewritten for each use stays an example.

## The audit skills

`.agents/skills/audit/` and each `audit-<viewpoint>/`. Look at every specialist for each of these, this one included. Several ask about the criteria themselves.

- **W81**: What the entry says of the briefs, the reports, the scripts and the files of the specialists is so, and [common.md](../audit/common.md) and the entry agree on who does what.
- **W82**: [running-the-app.md](../audit/running-the-app.md) and each skill's own page about trying things out describe every function as it is in `scripts/`: its name, its arguments, what it returns, and the traps, which still exist.
- **W83**: Every place that the criteria name (a file, a table, a class, a screen, a label) exists, and holds what the item looks for there.
- **W84**: Every item can still be met or broken by the app. None asks for something that was removed or decided otherwise in `docs/`.
- **W85**: [audit: needs all that changed since the last audit] What the app has gained since the criteria were last changed is covered.
- **W86**: Each reason in `left-out.md` still holds: what isn't used is still not used, and what was left to another specialist is in that one's criteria.
- **W87**: The lines between the specialists meet. For each "belongs to", the other skill takes it. Nothing is claimed by two or refused by both.
- **W88**: No specialist states in its own folder what `common.md` or `running-the-app.md` says for all, or says it differently. A specialist's own rule for what is a finding is no looser than that of `common.md`, except that a broken rule of `docs/` may be a low finding without a harm to name.
- **W89**: Two agents would answer each item alike: it names what to look at and what is right. Quote the item that only asks whether something is good.
