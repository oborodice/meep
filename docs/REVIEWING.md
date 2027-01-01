# Reviewing a change

Before opening a pull request, check the whole diff against [AGENTS.md](../AGENTS.md), the rules in `docs/` that it touches, the list below and, for an agent, the rules for [commits and pull requests](../.agents/skills/working-rules/records.md). The [`review-pr`](../.agents/skills/review-pr/SKILL.md) skill has it checked by eyes that didn't write the change, where there are any, and adds the items of the [criteria](#where-text-goes) that concern the change.

## Docs and wording

Apply each item to the text the change adds or alters: README, `docs/`, AGENTS.md, code comments, test names and UI text. Then search for every other mention of what changed, and update what no longer holds.

For each section the change adds or alters, and the document around it:

- Flow: the sections come in the order a reader needs them, and each follows from the one before.
- Size: each section covers one topic; split one that covers several, and merge one too small to stand alone.
- Titles: each heading names what the section holds, in the style of the other headings.

For the text within a section:

- Flow: sentences and bullets follow in the order the reader needs them.
- Length: each sentence carries one idea, and is short enough to read once; split long ones.
- Wording: plain, exact words, the same term for the same thing, and spelling in American English.
- Lists: separate items, steps and choices go in bullets or numbered steps; text that reads as one flow stays prose. No code blocks inside ordered lists.

For the content:

- Accurate: each statement matches the code as it is now, including names, paths and commands. `npx vitest run tests/markdown-commands.test.ts` checks that every script a command runs exists. `npx vitest run tests/markdown-examples.test.ts` checks the imports in TypeScript examples: each project file exists and exports the names.
- Nothing lost: each rule or check that the change removes stands somewhere else, where its reader is led, or is no longer needed.
- Consistent with the rest of the docs: the same terms, heading style and table style.
- Nothing repeated across sections or documents; link instead.
- Links point at the most specific heading, and they all resolve: `npx vitest run tests/markdown-links.test.ts` checks the relative ones, anchors included.
- Every sentence tells the reader something they can act on or need to know; cut the rest.
- A new rule reaches whoever writes, reviews and audits, as [Auditing the whole codebase](#auditing-the-whole-codebase) asks. Compare what it means, not its words, with the rules that stand: no test sees that two texts say the same, or that a line added to a section of a skill is a rule.
- Text follows every rule it touches, not only [Language](CODE.md#language), [Comments](CODE.md#comments) and [Text](UI.md#text): rules about text sit in other sections too.

### Where text goes

Each kind of text has one place. When a rule or a reason would sit in two, keep it in the place below and link to it from the other.

- README: what Meep is, the entry for people who use it and self-host it.
- `docs/`: the project rules and criteria a developer needs. A line belongs there only when a change somewhere else in the code would need it and couldn't find it in the code it touches.
  - Choose the document by who needs the line, and when:
    - CONTRIBUTING.md: what every contributor needs (setup, the local servers and data, the checks, pull requests).
    - MAINTAINING.md: what only the maintainer does (releasing, fixing a severe security flaw).
    - CODE.md, UI.md, TESTING.md, ARCHITECTURE.md or DEPENDENCIES.md: what a kind of change needs while it is written.
    - REVIEWING.md: what is checked once the change is done.
  - What holds at one place (one module, one constant, one component, one test helper) goes in a comment there.
  - What a reader finds by looking stays out: a name, a path, a value in a config file, what a command prints or its `--help` shows.
  - Before adding a line, fold it into an existing one where it can be.
- AGENTS.md: the entry an agent reads on every turn. It holds only the rules that break things if missed on any change, and one line per document saying which kind of change calls for it. A rule that stands in `docs/` because people need it too gets one line, a link without the details, when missing it does harm and no kind of change would lead an agent to it. Under "Language", it links to what isn't in English here, where the skills look for it.
- The criteria (the [`criteria`](../.agents/skills/criteria/SKILL.md) skill and [`.agents/criteria/project/`](../.agents/criteria/project/); a file for each viewpoint, or up to three): the detailed rules that a developer doesn't need, as numbered items that only agents read, whether they write, review or audit.
  - An item says what has to hold, and links to `docs/` for what stands there.
  - Where a viewpoint is divided, an item goes in the first of these files that fits, with the name in round brackets after its number:
    - `<viewpoint>.md`, without a name: it would be right word for word in any project.
    - `stack/<viewpoint>.md`, with the tool's name: it would be right in a project with the same tools. What needs components goes with their framework.
    - `.agents/criteria/project/<viewpoint>.md`, with Meep's: the rest, such as what asks to keep to a choice of Meep's that `docs/` states.
  - An item that only audits read begins with `[audit: …]` after its number; one with parts has the mark only in the first of its files. The mark gives the reason: a change can't show whether the item holds, or the list or section that it names asks the same of every change.
  - An item with parts of several kinds stands in each file with its own part, under the same number and heading. A link to `docs/` that only gives a source or says what a word means, the name of a skill, a path that the tools' templates use, and a single word of a tool among examples make no part.
  - How to look for what breaks it (commands, states to open, the order, which part to take) goes in the skill of its audit. What to try stays beside an item that is easier to follow with it.
- The working-rules skill: the rules that several skills share, apart from the criteria and those in `audit/`. In [`records.md`](../.agents/skills/working-rules/records.md), the rules for commits, pull requests, issues and the language of what agents write. In its [`SKILL.md`](../.agents/skills/working-rules/SKILL.md#handing-work-on), who does a step that needs a reader of its own. In [`private-findings.md`](../.agents/skills/working-rules/private-findings.md), which findings stay out of public places, and where they go.
- The work-issue skill: how the agent's work proceeds. Instead of stating rules, it points at working-rules and `docs/` and has the agent pick the items of the criteria by their headings. What only its agent does, such as locking its worktree, goes at the step where it does it, or, when it is only for the fix of a severe security flaw, in [`severe-flaw.md`](../.agents/skills/work-issue/severe-flaw.md); what anyone may do, such as cleaning up the local D1, stays in `docs/`.
- The review-pr skill: how a review goes and, in its script, how the criteria are picked by their headings, for whoever writes a change too. It states no rule for the change itself.
- The merge-pr skill: how an approved pull request is merged, what has to hold before that, and what to do with each result. What counts as an approval stands in AGENTS.md.
- The work-milestone skill: how the session that talks with the maintainer takes several issues to merged pull requests, and what it may do itself. What holds also while it isn't open stands in AGENTS.md.
- The audit skills: how to look for what breaks the criteria, what counts as a finding and how it is checked. They link to `docs/` for what the project decided, and state no rule of their own.
  - `audit/common.md`: what every specialist needs, and review-pr with them.
  - `audit/running-the-app.md` and its scripts: how to run and drive the app.
  - A specialist's own folder: what only that one needs. Its `left-out.md` accounts for what the audit doesn't ask, which nobody needs who writes or reviews a change.
- Code comments: the reason or deliberate choice that holds only at that place, which names and types can't give. They stand on their own: point only at files in the repository.
- The records of the work (commit messages, pull request bodies, issues and their comments): for an agent, as [Commits, pull requests and issues](../.agents/skills/working-rules/records.md) describes.

## Smoke-testing how agents work

A pull request needs a smoke test when it mainly changes how agents work:

- the [`work-issue`](../.agents/skills/work-issue/SKILL.md) skill or its scripts, the [`review-pr`](../.agents/skills/review-pr/SKILL.md) skill or its scripts, the [`merge-pr`](../.agents/skills/merge-pr/SKILL.md) skill or its scripts, the [`work-milestone`](../.agents/skills/work-milestone/SKILL.md) skill, the [`working-rules`](../.agents/skills/working-rules/SKILL.md) skill, an [`audit`](../.agents/skills/audit/SKILL.md) skill or its scripts, the [criteria](#where-text-goes) when more changes than a new or reworded item, or AGENTS.md
- a rule or step in `docs/` that agents follow whatever the issue is about, such as how to run the checks or review

Other changes to `docs/` need none: what the app does, a fact about the code, or a rule or step for only one part of the app or one kind of code, such as touch sizes or redrawing the icons. A pull request that changes only the repository's `scripts/` needs none either: those scripts have tests of their own, and the steps that call them stay the same.

Before merging, the maintainer, or an agent session working with them, tries the change:

- For an audit skill or the criteria, run `audit` with `dry-run` on a viewpoint that passes through the changed text. When only a script and the lines that describe it changed, running that script on the real app or code is enough.
- For review-pr, run it on a change with mistakes put in on purpose, some against the list above and some that only an item of the criteria names, and on one without. Its own worktree holds the reviewed change, not `origin/main`; the rest below applies as it stands.
- For merge-pr, work-milestone, or a rule on the session that talks with the maintainer, such as who writes a change, when work starts or what approves a merge, give new sessions the situations that the rule is about, one message of the maintainer's at a time, in one of two ways:
  - On paper: the session only answers what it would do and where it would wait. No command runs, so check its answers.
  - In a [throwaway copy](../.agents/skills/audit-bugs/SKILL.md#scripts-in-a-throwaway-copy) made from the pull request's worktree, with a stand-in for `gh`: the session can go on without reaching GitHub, even through `publish.ts`, which there pushes to a local folder. A change to merge-pr's script needs this way. The copy's `main` is the pull request's commit, so the session reads everything in the copy.
- For anything else, run work-issue once as new work on a small open issue whose work uses what changed, not only the step around it, then as a follow-up on the pull request it opens. Asking for a smoke test doesn't choose the issue: the session proposes one and waits for the maintainer to name it. The session may write the follow-up's feedback itself.

In each:

- Whoever follows the changed text isn't told what is tested: hand the run on as [Handing work on](../.agents/skills/working-rules/SKILL.md#handing-work-on) says.
- The agent's own worktree starts from `origin/main` and holds main's copies, so tell it to read the skill, AGENTS.md and `docs/` from the pull request's worktree, and to run the skill's scripts by their path there. Only when the pull request also changes the repository's `scripts/`, which run inside the agent's own worktree, start the work from the pull request's branch. For an audit skill, the worktrees are made at the pull request's commit, as [step 1](../.agents/skills/audit/SKILL.md#1-prepare) says. Tell the agent nothing else the changed text should tell it.
- Check that every command runs as written, the agent opens the documents the change points at and follows each changed step, and its report names no step that was unclear or failed.
- Post the result as a comment on the pull request, and name there each change that the run didn't use. Each remark of the agent ends in one of three places: fixed in the pull request, in an issue, or answered in that comment with the reason why it needs neither. What is [private or in doubt](../.agents/skills/working-rules/private-findings.md) goes in none of them: the comment gives only the number of such findings.

## Auditing the whole codebase

The reviews above keep each change to the rules, and still miss things. The [`audit`](../.agents/skills/audit/SKILL.md) skill looks for those in the whole codebase. Apart from the dry run of a [smoke test](#smoke-testing-how-agents-work), only a person starts it: from time to time, without a fixed schedule, and above all after a release with large changes.

Writing a change, reviewing it and auditing the codebase look at the same things: what one round misses, a later one finds, and that is how the codebase converges. So all three share the same rules, and a rule that only some of them have is a defect. It stands once: in `docs/` when a developer needs it, else in the [criteria](#where-text-goes); only the rules for commits, pull requests, issues and the language of what agents write are in [`records.md`](../.agents/skills/working-rules/records.md), and audits leave them out, apart from those on searching for the same mistake elsewhere and on the language. Whoever writes a change, reviews it or starts its review answers for each heading of the criteria whether the change concerns it. Under those that it does, every item is read, except those [marked for the audits](#where-text-goes); an audit goes through all of them.

Whatever the list above and the rules in `docs/` ask of a change, the criteria of a viewpoint ask of the code and text that stand. A new rule in `docs/` gets its item, or a place in one, in the same pull request. A viewpoint's `left-out.md` may leave a rule out for one of these reasons only:

- A check or a test settles it on every change.
- Another viewpoint asks it, in an item that `left-out.md` names.
- It can't be asked of what stands, such as whether a change lost something. Then `left-out.md` names what is asked instead, if anything is.
- There are too many places to ask it of all. Then an item asks it of a chosen part, and `left-out.md` names that item.

That breaking a rule costs little is no such reason: it makes the finding a low one.

An audit misses things too, so one that finds nothing doesn't show that nothing is there, and no run is the last. When a bug turns up that a rule would have prevented, add the rule where all three read it: in `docs/`, or as an item in the criteria of the viewpoint that covers it, with a number that no item has had, since old records name those that are gone. Put it under a heading that whoever makes or reviews such a change picks.
