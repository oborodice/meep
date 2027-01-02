# Where rules go

Where a rule stands so that everyone who needs it reads it, how an item of the [criteria](../criteria/SKILL.md) is written, and where the files of the skills go. For whoever adds, changes or removes a rule, or a file of the skills. Where any other line of a document goes is in the criteria on [documents](../criteria/docs.md#where-text-goes). `docs/` stands for the folder that holds the project's documents, whatever its name.

What holds in one project only stands in `.agents/project/working-rules.md` in the root of that project: read it too if it exists.

Writing a change, reviewing it and auditing the codebase look at the same things: what one round misses, a later one finds, and that is how the codebase converges. So all three share the same rules, and a rule that only some of them have is a defect. Each has one place:

- In `docs/`, when someone from outside who knows the trade would be stuck or break something without being told: a choice of this project, how a general rule is applied here, or what breaks devices, data or the API.
- In AGENTS.md, when it breaks something if missed on any change, as [W61 and W94](../criteria/docs.md#agentsmd) say.
- In the criteria otherwise, as an item: general rules, the pitfalls of a tool, and what only agents need.
- In `.agents/project/<skill>.md`, when it says how a skill's work goes in this project only ([which file](#where-the-files-of-the-skills-go)).
- In [records.md](records.md), only the rules for commits, pull requests, issues and the language of what agents write. Audits leave them out, apart from those on searching for the same mistake elsewhere and on the language.

A rule of the criteria stands in `docs/` too when someone who changes the project without an agent needs it, such as for writing a comment or a document there. `docs/` then says only what that reader needs, and who changes one of the two changes the other. What anyone who knows the trade knows stays out of `docs/`.

Whoever writes a change, reviews it or hands on its review answers for each heading of the criteria whether the change concerns it, except for the few that hold for every change. Under those few and those answered with yes, every item is read, except those marked for the audits. An audit goes through all of them.

When a bug turns up that a rule would have prevented, add the rule where all three read it, for the viewpoint that covers it, under a heading that whoever makes or reviews such a change picks.

## Writing an item

- An item says what has to hold, and links to `docs/` for what stands there. A new rule in `docs/` gets its item, or a place in one, in the same pull request.
- Its number is one that no item has had, since old records name those that are gone.
- Each viewpoint has a file of its name. Where a viewpoint is divided into up to three, an item goes in the first of these that fits, with what it is about in round brackets after its number:
  - `<viewpoint>.md`: it would be right word for word in any project, or wherever there is what its mark names. Without a mark, it holds everywhere.
    - A mark names a standard technology that many projects have, such as browsers, HTML, CSS, HTTP or SQL, or GitHub, which these skills need anyway. The item holds only where the project has it, and the mark names only what the item needs. What GitHub brings along, such as Dependabot, counts as GitHub.
    - A product, a tool or a programming language, such as Svelte, Tailwind or TypeScript, is no mark. What is about a language goes with the stack that uses it. In a general item it is only ever one example among several.
    - Where only a part of an item needs such a technology, that part follows the item in the same file, as a line indented by two spaces that begins with its mark: `- (browsers): …`.
    - Brackets that hold only names of such technologies are a mark. Any others, which some items of `security` have, say where the item comes from or what it is about.
  - `parts/criteria/<viewpoint>.md` in the skill of a [stack](#the-two-sides), with the tool's name: it would be right in a project with the same tools. What needs components goes with their framework.
  - `.agents/project/criteria/<viewpoint>.md`, with the project's name: the rest, such as what asks to keep to a choice that `docs/` states.
- A viewpoint that only the project has isn't divided: all its items stand in its file in `.agents/project/criteria/`, without the name.
- An item with parts of several kinds stands in each file with its own part, under the same number and heading. What stands only in this project, such as a link to one of its documents, goes in the project's file even when it only gives a source or says what a word means. The name of a skill that other projects get too, a path that the tools' templates use, and a single word of a tool among examples make no part.
- An item that only audits read begins with `[audit: …]` after its number; one with parts has the mark only in the first of its files. The mark gives the reason: a change can't show whether the item holds, or the item or section that it names asks the same of every change.
- How to look for what breaks it (commands, states to open, the order, which part to take) goes in the skill of its audit. What to try stays beside an item that is easier to follow with it.

## Leaving a rule out of an audit

What the rules in `docs/` ask of a change, the criteria of a viewpoint ask of the code and text that stand. A viewpoint's `left-out.md` may leave a rule out for one of these reasons only:

- A check or a test settles it on every change.
- Another viewpoint asks it, in an item that `left-out.md` names.
- It can't be asked of what stands, such as whether a change lost something. Then `left-out.md` names what is asked instead, if anything is.
- There are too many places to ask it of all. Then an item asks it of a chosen part, and `left-out.md` names that item.

That breaking a rule costs little is no such reason: it makes the finding a low one.

## Where the files of the skills go

- `<skills>` holds the skills that are for any project. One of them, `criteria/`, holds the detailed rules, a file for each viewpoint, divided as [Writing an item](#writing-an-item) says.
  - They name nothing of one project and link to nothing that stays in it, and neither does the skill of a stack. A skill that only one project can use is the exception.
- The folder `stacks/` beside it holds the skill of a [stack](#the-two-sides).
- `.agents/project/` holds what the skills read that holds in this project alone: its criteria in `criteria/`, and beside them, under the name of a skill, [what that skill reads](SKILL.md#what-holds-in-one-project-only).
  - What a reader needs only with one page of the skill goes in `<skill>/<page>.md` there instead, so that nobody else reads it. A page of which nothing holds elsewhere stands only there, and `<skill>.md` links to it. So does a script that only this project can use, in `<skill>/scripts/`: it works without the skills.
  - A file that a skill's own script reads stands directly in `<skill>/`, where that script looks for it.
  - Short values that a script or an agent looks up go in its `.agents/project/settings.json`, as [What a project sets](SKILL.md#what-a-project-sets) lists.
  - There is a file only where there is something to say.
  - What developers need too stays in `docs/`, and the project's file leads there.
- Any other page that several skills share is in the `working-rules` skill, or in `audit/` when it is about looking for problems or running the app: what installs skills copies only folders with a `SKILL.md`, and not every such tool follows symlinks.
- A skill that only agents and other skills read, as `criteria` and `working-rules` are, says so in its description and at the start of its page, and names there what a person starts instead: some tools list it like any other.
- A skill's own `scripts/` holds only what relies on that skill's steps, such as work-issue's worktree lock. What other skills only run, and don't import, may also stay in the skill that it belongs to, as the script that prints the criteria does in review-pr's.
- The texts of the skills, and the messages of their scripts, name a skill's script as `<skills>/<skill>/scripts/<file>`, as [Running the skills' scripts](SKILL.md#running-the-skills-scripts) says: the skills don't stand in the same folder in every project. What belongs to one project, such as its `docs/` and its CI, names the real path there.
- `working-rules/scripts/` holds the small parts that the scripts of all skills are made of, such as running a command, reading the arguments, GitHub and worktrees, and the commands that [records.md](records.md) names.
  - A script imports nothing of the project, also where the project has the same part: what it needs to know of the project, it reads from the project it is started in, as [Running the skills' scripts](SKILL.md#running-the-skills-scripts) lists.
  - The `package.json` in a folder `scripts/` makes Node.js read the files as modules, whatever the project's own says.
- `audit/scripts/` holds what the audit skills share, with each other or with review-pr and work-issue, including what scripts of two or more skills do in the running app or read from it.

### The two sides

A skill for any project and the skill of a stack, which is for projects with the same few tools, don't depend on each other in either direction: each works where only its own side is installed.

- **Nothing points across**: no file imports, runs, links to or names one of the other side. Skills of the same side may rely on each other.
- **A script and the text on it stand on the same side.**
- **What both need and is small is held by both**, equal but for the folders that it imports from. Its test stands on the general side.
- **What the skill of a stack adds stands in its folder `parts/`**, which has the form of `.agents/project/`: the items in `parts/criteria/<viewpoint>.md`, and in `parts/<skill>.md` and `parts/<skill>/<page>.md` what is read with that skill or its page. So the general side works with any stack, or with none.
  - `what-to-read.ts` puts the items in with the others, and names the pages that go with `work-issue`, `review-pr`, `audit` and the audit skills, so there are none for other skills.
  - `find-parts.ts` looks for such a folder in the skills beside its own, in `stacks/` beside them, in the project's `.agents/skills/` and `.claude/skills/`, and in the plugins of the same marketplace. It doesn't find a skill installed for the whole computer from one installed in a project.
- **A general page names no product as what a project has**, only as one example among several.

## What each skill holds

- **working-rules**: the rules that several skills share, apart from the criteria and those in `audit/`, and in `templates/` what a pull request, an issue and the draft of an advisory look like where the project has no template. Its `SKILL.md` says what to look at before choosing a way, what to do where a project lacks what a step needs, and who does the work that a skill hands on, and [Private findings](private-findings.md) which findings stay out of public places, and where they go.
- **work-issue**: how the agent's work proceeds. Instead of stating rules, it points at working-rules and `docs/`, and has the agent pick the items of the criteria by their headings. What only its agent does, such as locking its worktree, goes at the step where it does it, or, when it is only for the fix of a severe security flaw, in `severe-flaw.md`.
- **review-pr**: how a review goes and, in its script, how the criteria are picked by their headings, for whoever writes a change too. It states no rule for the change itself.
- **merge-pr**: how an approved pull request is merged, what has to hold before that, and what to do with each result. What counts as an approval, and what it outlasts, stands in AGENTS.md too, since it also holds while this skill isn't open: who changes one of the two changes the other.
- **work-milestone**: how the session that talks with the maintainer takes several issues to merged pull requests, and what it may do itself. What holds also while it isn't open stands in AGENTS.md. One such rule, that answering the maintainer comes before everything else, stands in both: who changes one of the two changes the other.
- **smoke-test**: which changes to how agents work are tried out before their merge, and how. That they have to be stands in AGENTS.md.
- **The audit skills**: how to look for what breaks the criteria, what counts as a finding and how it is checked. For what the project decided, they go by `docs/`, and state no rule of their own.
  - `audit/common.md`: what every specialist needs, and review-pr with them.
  - A specialist's own folder: what only that one needs. Its `left-out.md` accounts for what the audit doesn't ask, which nobody needs who writes or reviews a change.
