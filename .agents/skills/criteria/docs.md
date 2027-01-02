# Documents

Each item names what is right. "The documents" are README.md, SECURITY.md, `docs/`, AGENTS.md, the skills and the criteria. `docs/` stands for the folder that holds the project's documents, whatever its name, and `<skills>` for the one that holds the skills.

## Every change

Every change, also one that touches no text.

- **W90**: Every other mention of what changed still holds, wherever it stands: in the documents, the comments, the test names, the text of the app, the files in `.github/`. Search for the names, numbers, labels and behavior that the change touches.
- **W91**: Nothing is lost: each rule, check or statement that the change removes stands somewhere else, where its reader is led, or is no longer needed.
- **W92**: The change keeps every rule that it touches in AGENTS.md and in the documents that AGENTS.md names for it, those on code too. Rules about text also stand in other sections than those on language and text.

## How it reads

Every text that a change adds or alters: in the documents, in a code comment, a test name or the app.

- **W34**: The sections come in the order in which a reader needs them, and each follows from the one before. Each covers one topic: one that covers several is split, and one too small to stand alone is merged. Each heading names what its section holds, in the style of the other headings, and nothing stands under one where its reader wouldn't look. Tables have the style of the others. A section that a change adds or alters also fits the document around it, by this item and W35.
- **W35**: Sentences and bullets follow in the order in which the reader needs them. When a step or a rule holds only under a condition, the condition comes first. Each sentence carries one idea and is short enough to read once. Its words are plain and exact, and the same thing has the same term (W43). A term that the document's reader may not know is explained or linked where it first stands. Nothing is said by a double negation, or by an exception to an exception, where it can be said straight: readers easily take such a sentence for its opposite.
- **W93**: Separate items, steps and choices stand in bullets or numbered steps, and text that reads as one flow stays prose. Before a list of conditions, the text says whether all have to hold or one is enough. No code block stands inside an ordered list.
- **W96**: A paragraph or list item holds one subject, and its beginning shows which, so that a reader who scans for a rule finds it. A rule or a warning about something else has a place of its own; several sentences about the one subject stay together. In a numbered list of steps, each holds one action, or a few that are always done together. What explains one step stands in it; background that changes nothing about what to do stands before or after them all. What the reader has to do or know to get through is a step itself, or stands before the step that needs it. It doesn't stand after that step, and nowhere in round brackets or in a note: whoever follows one step at a time meets it there too late or not at all.
- **W97**: Each sentence tells the reader something that they can act on or need to know. None repeats its heading or what was just said in other words, announces what comes next, rejects what nobody would assume, or only calls something important, simple or powerful. Bold marks what a reader looks for, not every other phrase.
- **W98**: A claim that something is better, faster, usual or recommended gives what shows it: a measurement, a source, or the reason that holds here. Where the text says what happens, "usually", "should" and "may" stand only when the outcome does vary, and where the reader has to act on it, the text says what it depends on.

## What each document states

Every change to a document, to a description of the API or to a comment that speaks of another place, and every change to what one of them describes. Every statement about the app, the code, the settings or a tool holds today. The words after each document say what decides most of its statements.

- **W1**: README.md: what the app is and does, what each linked document holds, the license.
- **W6**: The document on the packages: the reason given for each package that is held back still holds at the installed versions.
- **W7**: The description of an API: every summary and description in it against what the code does, for each answer, order, default and time it mentions. Where names and types don't show them, it also gives the unit of a number, and what null, an empty value or a parameter that is left out means.
- **W8**: Comments that speak of another place: a file, a function, a document, a setting that must be changed together, a tool's behavior "at this version". What they say of it holds.
- **W9**: The documents on code and tests: each convention names a file, helper, setting or warning that still works as told; each reason ("otherwise …", "since …") still holds.
- **W10**: The document on the architecture: what each folder holds; each "only", "never" and "one entry point", by searching for a second; each number.
- **W11**: The document on the UI: each color, size, class, component and established word is the one the app uses. For a rule that the app follows nowhere, the rule is the finding.

## Names and links

Every change to a link or a name in a text, and every change that renames, moves or removes something, or changes what it does.

- **W12**: Every link to another site opens, and leads to what the text says is there, at the version in use.
- **W13**: Every file, function, constant, setting, flag, label of the app and message that a document names exists under that name.
- **W14**: What a name stands for is still what the text says: for each function, helper and script that a document tells the reader to use, read it, and compare its arguments, its result and its limits.
- **W15**: Read the section that each link leads to: it still says what the link promises, and no more specific heading does.

## Steps

Every change to a step, a command or an example in a text, and to a script or a setting that one relies on.

- **W21**: Setting up works from an empty folder, in the order written, both for running the app and for developing it. Nothing is needed that the text doesn't name before it.
- **W22**: Updating and releasing: follow the steps for an update of a clone at the latest release, and those for a release up to the push. Each file with the version in it is named, and what a release may ask beyond the command is where the reader is sent.
- **W23**: Every other command in `docs/`: run it, or compare its flags with the tool's `--help` at the installed version. It prints, makes or changes what the text says. For each command in `docs/`, those of W21 and W22 too, the text also names what else it changes of the reader's, such as their data, settings or account. A reader may open only one section: each says in which folder, on which device or for which repository its commands run, unless its readers are there anyway, such as developers in their checkout. Each works when pasted into the shells that its readers have, such as zsh, the default on macOS. So what explains it stands in the text before it, not in a comment behind it: zsh passes that on as arguments.
- **W24**: Every command in the skills, run or compared in the same way, in the order in which the skill reaches them and from the folder it says. A comment behind one may stay when it is true: an agent's shell isn't interactive, and skips it. What a later step uses, an earlier one has made.
- **W25**: Every example in the documents that is to be copied runs as it stands, once the values to replace are filled in (W102), and shows what the text says it shows. What it leaves out is marked there, such as by a comment.
- **W102**: A value that the reader has to replace can be told from one to copy, and its name or the text before it says what goes there or where to find it. One that looks real, such as a version or a date, is named as an example: otherwise the command runs as it stands and does the wrong thing.
- **W26**: A step that can fail or ask something says what the reader sees and does then: a question that waits for an answer, a wait of minutes, an error that is expected. Compare with the messages in the script's code. Where a step can go wrong without an error, and a later step or the safety of the reader's data rests on it, the text says how to see that it worked.
- **W27**: Before a step that can't be undone (deleting, resetting, signing every device out, a name that can't be changed), not after it, the text says so and names what is lost.
- **W74**: No fixed procedure is left to type by hand, in `docs/`, AGENTS.md or a skill: the same commands in the same order, or a value to look up in the same way. What everyone uses unchanged is a script. The text says when to run it, and keeps only the steps that need judgment. What has to be rewritten for each use stays an example.

## What is missing

Every change that adds a setting, a script, a folder or an error, or something that breaks when it is changed elsewhere.

- **W31**: For each setting, each script that people are to run and each folder at the top of the repository, the document for that kind of thing covers it.
- **W32**: For each error that stops someone who installs or updates the app, the message or the document on installing says what to do.
- **W33**: What breaks devices, production data or the promise of a public API when someone changes it, and can't be seen at that place, is a rule in AGENTS.md or `docs/`. Search the comments for warnings about things that a change elsewhere can break.

## Documents against each other

Every change that adds or changes a statement, a rule or a term in a document.

- **W41**: No two documents give different answers. Compare what more than one of them speaks of: the checks to run and when, who merges, what the hook and CI do, versions, what goes in an issue or a pull request, how long something is kept, what may be read or run.
- **W42**: No rule and no explanation stands in two places, also in other words: neither in two documents nor in two sections. That holds above all for a hard rule, or a rule of `docs/` that a skill or the criteria touch. Compare what a text means with those that stand, not its words: no test sees that two say the same. A short reminder that links to the other place is fine; two texts that have to be changed together are not. W100 names the three exceptions.
- **W100**: W42 has three exceptions. One is a rule of the criteria that someone who changes the project without an agent needs too: `docs/` says it as well, as briefly as that reader needs it, and both say the same. Another is what a skill for any project needs and a document of this one says too, which then names the skill's page. The last is a rule that [Where rules go](../working-rules/where-rules-go.md#what-each-skill-holds) names as standing both in AGENTS.md and in a skill.
- **W43**: The same thing has the same name everywhere: in the documents, the skills, the description of the API and, where it is shown, the app. Report a second name only where a reader would take it for another thing, or searching for one misses the other.
- **W44**: A rule or a step says who follows it, where that isn't plainly the reader. A rule also says when it applies and what counts as following it. Take each rule that an agent has to decide by, and think of two agents who read it: if they would do different things, quote the words that allow both.
- **W45**: An exception stands with its rule, or is linked from there. Search the documents for "except", "exception", "unless" and "only when", and look at the rule each one bends.

## Where text goes

Every change that adds or moves a rule, a reason or a line in a document, every line that may belong in one, and every new skill or change to what one does or to its description. The harm is that of a rule nobody finds, or of two that drift apart: name it for each finding.

- **W51**: A line stands in the documents for developers only when a change somewhere else in the code would need it and couldn't find it in the code that it touches. What holds at one place, such as a module, a constant, a component or a test helper, is a comment there. What a reader finds by looking stays out: a name, a path, a value in a configuration file, what a command prints or its `--help` shows. What an existing line can take in gets no line of its own.
- **W52**: Each rule is in the document that its reader opens, chosen by who needs it, and when. What anyone may do, such as cleaning up a local database, stands in `docs/`, not in a skill. Compare AGENTS.md's list of documents, the opening sentences of each document and what stands in it.
- **W53**: The documents stand on their own. No sentence relies on an issue, a pull request, a conversation or a file that a clone doesn't have.
- **W54**: Nothing describes a plan as if it were there, or a past state as if it were the present: "now", "yet", "soon", "currently", "no longer", "for the time being", a date. Look at each and see whether it still holds.
- **W55**: README.md says what the project is, and leads each reader (who uses, who installs, who writes a tool, who contributes) to their document, and nothing that they need first is only elsewhere.
- **W56**: Each rule for what the code, the text or the app has to be stands in `docs/` or in the criteria, where whoever writes, reviews and audits reads it: in which of them, and how an item is written, stands in [Where rules go](../working-rules/where-rules-go.md). Apart from that page and the rules for commits, pull requests, issues and the language of what agents write in working-rules' `records.md`, no section of another skill holds one, nor does a line added to such a section, and the reason in each `[audit: …]` holds: a change can't show whether the item holds, or what the reason names asks the same.
- **W95**: A skill says what it takes, what it does, what it returns and which work it hands on. Who does that work stands only in [Handing work on](../working-rules/SKILL.md#handing-work-on), and what the skill asks doesn't depend on who started it. What may differ is what makes the result right or lets it be trusted, such as the language of a report, or that a reviewer who wrote the change says so. Who may start, post or merge something is a permission, which this item doesn't concern.
- **W99**: The description of a skill says what the skill does, in the words that someone who needs it would use. An agent picks a skill by this text alone, so for one that an agent may start by itself, it also says when to use it and, where another skill could be taken for it, when not to.

## AGENTS.md

Every change to AGENTS.md or to the files of the tools, and every change that adds a document, a section or a kind of rule, which may need its line there.

- **W61**: An agent reads it on every turn, so it holds only the rules that break something when they are missed on any change, and a line for each document. Each hard rule breaks something when it is ignored today, and more than one kind of change can break it: one that matters for a single kind only belongs in that kind's document. Each name, number and reason in it is right.
- **W94**: A rule that stands in a document because people need it too has a line in AGENTS.md only when missing it does harm and no kind of change would lead an agent to it: a link, without the details.
- **W63**: Every document that a change can call for has its one line, and the line names the kinds of change that the document covers. For each section of each document, see whether someone who makes such a change would be sent there.
- **W64**: It names nothing that only one tool has, and the files of the tools (`CLAUDE.md`, `.claude/`) only point at the shared ones. Look at what in the skills works with one tool only, and whether another tool's agent is told what to do instead.
- **W65**: An agent that follows it with a skill meets no contradiction: who may commit, push, merge, open issues, start other agents, and what stays unread. Read it next to each skill's own bounds.

## The skills

The folders in `<skills>/`, apart from `criteria/`. Every change to a skill or its scripts. Look at all of them for each of these.

- **W71**: Each statement about a script holds: when it stops, what it prints, what it locks and leaves behind. Read each script next to every sentence that names it.
- **W72**: work-issue, review-pr and merge-pr: each states how the work proceeds, and links to working-rules' `records.md` for the rules for commits, pull requests, issues and the language of what agents write, and for the others to the project's documents, itself or through `.agents/project/<skill>.md`. Each link's section still holds what the step needs.
- **W73**: Every way through a skill reaches an end. For work-issue: new work, a follow-up, no change to the UI, a stop before building, a conflict, red CI. For review-pr: one part, all parts, no agents to start, a pull request from outside. For merge-pr: no approval, a pull request that was merged another way, and each result of its script. For any other: each case that its text or its scripts tell apart. In each, no step needs what this way skipped, and what was set up is taken down.

## The audit skills

`<skills>/audit/` and each `audit-<viewpoint>/`. Every change to one of them, to the criteria, or to something in the app that an item names. Look at every specialist for each of these, this one included.

- **W81**: What the entry says of the briefs, the reports, the scripts and the files of the specialists is so, and [common.md](../audit/common.md) and the entry agree on who does what.
- **W82**: The page that the audits share about running the app and each skill's own about trying things out describe every function as it is in `scripts/`: its name, its arguments, what it returns, and the traps, which still exist.
- **W83**: Every place that the criteria name (a file, a table, a class, a screen, a label) exists, and holds what the item looks for there.
- **W84**: Every item can still be met or broken by the app. None asks for something that was removed or decided otherwise in `docs/`.
- **W85**: [audit: needs all that changed since the last audit] What the app has gained since the criteria were last changed is covered.
- **W86**: Each reason in `left-out.md` still holds: what isn't used is still not used, and what was left to another specialist is in that one's criteria.
- **W87**: The lines between the specialists meet. For each "belongs to", the other skill takes it. Nothing is claimed by two or refused by both.
- **W88**: No specialist states in its own folder what `common.md` or the shared page about running the app says for all, or says it differently. A specialist's own rule for what is a finding is no looser than that of `common.md`, except that a break of a rule of `docs/`, or of an item that the specialist's skill names for this, may be a low finding without a harm to name.
- **W89**: Two agents would answer each item alike: it names what to look at and what is right. Quote the item that only asks whether something is good.
