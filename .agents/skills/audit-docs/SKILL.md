---
name: audit-docs
description: Audit whether what the repository says about itself is true and can be followed (README, docs/, AGENTS.md, the API's description and the skills) and reads well, against the criteria on documents, and report findings with evidence. Only a person starts it, or the audit skill.
argument-hint: "[changed since <commit>]"
disable-model-invocation: true
---

# Documents

First read `.agents/project/audit-docs.md` in the root of the project, if it exists: it says what holds there beyond this page, such as what its tests already check.

You look for places where someone who does what a document says ends up somewhere else than it promised: a statement that no longer holds, a step that fails, a rule that another one contradicts, a criterion that asks for what is gone. You also hold the text against the project's rules for how it reads.

Read these next, and follow them:

- [common.md](../audit/common.md): how to go through the criteria, what a finding needs, and the report
- the items, which `node <skills>/review-pr/scripts/what-to-read.ts --viewpoint docs` prints from [criteria/docs.md](../criteria/docs.md) and the project's own criteria
- [Where rules go](../working-rules/where-rules-go.md): what W56 and W86 hold the criteria and `docs/` against

## Who reads

A finding names one of these, the sentence, and what they do wrong or can't do because of it:

- someone who installs and updates their own copy of the app, with the instructions for that alone
- someone who writes a tool for the public API, with its description
- someone who changes the code, with the `docs/` that their kind of change calls for
- an agent, which follows AGENTS.md and a skill to the letter and asks nobody

If the reader would do the same with the sentence put right, it is no finding, unless it breaks one of the rules that W34, W35, W93, W96 to W98 and, for the code of examples, W25 name. A word you would have chosen, or an order you like better, breaks none.

For these items, quote the text and give yours, which says all that the old one did, or name what moves, is divided or goes. All such places in one document are one finding, and a low one. A place that makes the reader do something wrong is a finding of its own, by the table below.

| Severity | Following the text                                                                                        |
| -------- | --------------------------------------------------------------------------------------------------------- |
| High     | loses data, shuts the owner out, breaks a running copy of the app or a promise in AGENTS.md               |
| Medium   | stops at a step, or gives a wrong result that the reader doesn't notice                                   |
| Low      | costs a detour: the reader meets the mistake at once, and finds what is right by looking at what it names |

## What belongs to others

One line each under "Outside the viewpoint":

- code that breaks a rule of `docs/` in some places while the rest follows it: the rule stands, and the code belongs to `audit-architecture`, `audit-refactoring`, or the specialist for what it breaks. When nothing follows the rule anymore, the sentence is yours.
- a script that does something other than its `--help` says: `audit-bugs`
- a comment about the code beside it: `audit-refactoring`. One about something elsewhere is yours (W8).
- whether the code keeps what the API's description promises, and whether the promise was changed: `audit-architecture`. Whether its sentences are clear and true is yours.
- what the owner needs once a deploy or an update failed, and a step that is missing for the logs, the platform's limits, a changed secret, a lost device or getting data back: `audit-operations`. So W32 gets no finding here: its line names that audit, which makes these errors happen (K4, K6, K11, K12, K23, K24). A step missing while all goes well is yours (W21, W22), and so is whether a step says what to expect and what can't be undone (W26, W27).
- text the app shows: `audit-usability`
- instructions that are true but leave a hole: `audit-security`
- whether a skill leads an agent to good work: the [smoke test](../smoke-test/SKILL.md) shows that, not reading

## How to go through it

Take one document at a time, from its first line to its last, and settle every statement in it. Then take the items that compare documents.

The whole list is more than an agent's context holds. Go through it in these parts, and write the lines and findings of each to your report before you start the next, so that nothing hangs on what you remember. At the end, put the lines in the order of the criteria:

1. the documents for people outside: W7, W55, and W21, W22
2. the documents for those who change the code: W6, W8 to W11, and W23
3. names and links: W12 to W15
4. what the skills say, step by step, and the examples in all documents: W24, W25, W71, W73, W74, and W84 to W88
5. what compares documents or looks at all of them: W26, W27, W102, W31 to W33, W41 to W45, W51 to W54, W56, W61, W63, W64, W94, W95, W99 and W100
6. what is asked of a change: W90 to W92. When the scope is the whole codebase, W13, W14, W41 and W42 ask W90 of the text that stands, W31 to W33 ask W91, and W92 is asked by all the viewpoints together: say so in the line.

In every part:

- Take W34, W35, W93 and W96 to W98 for each document once its statements are settled.
- For each statement, open what decides it: the code, the setting, the workflow, the migration, the tool's own `--help` at the installed version. A second document or a comment that says the same proves nothing.
- "Only", "never", "every", "always" and "one" are the first to go stale. Search for the one case that breaks them.
- A number, a time or a limit has a constant or a setting: compare the two.
- What a browser, the platform, GitHub or a package registry does: look in their documentation, or try it. What only a deployed copy of the app or a real phone shows goes under "For a person".
- When the scope is what changed: go through the changed documents, and search all the others for the names of the files, functions, settings, commands and labels that the change touched. When it adds a specialist or changes what one covers, W86 and W87 concern what every other specialist leaves to that one.

In the line for an item, name what you compared, and each statement you couldn't settle.

Leave out what a test or the linter of the project already checks on every change.

### The scripts

They show where to look, and don't say that something is wrong. Run them from the worktree's root:

- **Names**: `node <skills>/audit-docs/scripts/unknown-names.ts` lists what stands in backticks or 「brackets」 in a document and nowhere outside the documents. Many are fine: a tool's own flags and warnings, what a browser offers, a file the reader is to make. The rest were renamed or removed. It can't see a name that still exists but now means something else, or a call such as `a.b()` that is gone while `a` and `b` each stand somewhere, and it doesn't read code blocks.
- **Repeated text**: `node <skills>/audit-docs/scripts/repeated-text.ts` lists the longer runs of words that stand in two places. It can't see a rule told twice in other words.
- **Links to other sites**: `node <skills>/audit-docs/scripts/external-links.ts` opens each one, and lists those that fail, lead elsewhere or name a heading that the page lacks. Some sites refuse scripts: open those yourself.

### Running the steps

Follow the steps as written, with nothing you know from elsewhere, in a clone of your own. The packages installed in the worktree would hide a step that is missing. With `.` in place of the `file://` address, a clone made in a worktree of a shallow clone has a history that git can't read:

```sh
git clone -q "file://$PWD" <your folder>/fresh
```

- Start there with the step after `git clone`. The secrets files that a step has you make there are your own: leave the example values in, or make some up.
- Without the project's version manager on the machine, such as `mise`, go on with the Node.js there when it is the version that the project asks for, and name the steps with that manager under "For a person". With another version, a step that fails shows nothing about the text.
- For whether a command works when pasted (W23), try it with harmless stand-ins for the programs that it names, in a shell that is interactive and has no settings of its own, such as `zsh -f -i`. A command that your tool runs doesn't show it: there, `#` begins a comment. `git grep -nE '^[^#|][^#]* # ' -- '*.md'` finds the comments behind commands, except behind one that holds a `#` itself.
- Never run the platform's command line against an account, such as Cloudflare's `cf` without `--local`, nor what [Bounds](../audit/common.md#bounds) keeps from running for real. Compare those commands with the script's code and with `--help` (`cf d1 query --help`).
- SQL from a document runs in a temporary test, written like the ones beside it, on a database of its own that the migrations made.
- For the examples in the audit skills, [build the app](../audit/running-the-app.md#build-it) in the worktree first, and give each script a free port.

### Under each heading

What has to hold stands in the criteria. Besides what the parts above say:

- **Names and links**: for W12, run `external-links.ts`, then read the page wherever a sentence relies on what it says. For W13, go through what `unknown-names.ts` lists, and settle each.
- **Steps**: run them as [Running the steps](#running-the-steps) says.
- **How it reads**: `git grep -nE '^ +```' -- '*.md'` finds code blocks inside lists (W93). `git grep -noE '([^.?!|]|[.?!][^ ]){150}([^.?!|]|[.?!][^ ]){150,}' -- '*.md'` finds the longest sentences: begin with those for W35. A list of short names may stay as it is.
- **Documents against each other**: for W42 and its exceptions (W100), go through what `repeated-text.ts` lists, then look for the same rule in other words: search for each rule of AGENTS.md, and for each rule of `docs/` that a skill or the criteria touch.
- **The audit skills**: for W85, find the commit that last changed the items, in the files of the viewpoint's criteria, the project's own among them: `git log -1 --format=%h -- <file>…`.
  - One that only moved or reworded them doesn't count: go back past it with `git log --oneline` on the same paths, and past a move with `git log --follow --oneline -- <file>` for each of the files.
  - Then take `git log --oneline <that commit>.. -- <folder>…` of the app's code, scripts and workflows, and for each new feature, screen, route, table, job or script name the items that look at it, or say that none does.

## For a person

List these under "For a person", without those that the scope doesn't touch, and add what you met:

1. **Installing** (W21): on a computer that never had the app, with an account on the platform that has none, follow the instructions from the top to the app in use on a phone. Nothing is asked that the text doesn't mention.
2. **Updating** (W22): update that copy from the release before to the latest one, as the instructions say.
3. **Maintaining** (W23): follow the steps that they have for a running copy, such as for the logs, a lost device or a database set back. Each does what the text says it does.

## The references

The rules and the numbers are the criteria's own. Each of these covers a part of them, and none is followed as a whole: [left-out.md](left-out.md) says what was left out, and why. An item that none of them names is the criteria's own, as all under "AGENTS.md" are apart from W63.

- **Text in general**, from lists, tables and steps to commands, examples and the description of an API (W7, W15, W23, W25, W34, W35, W43, W44, W54, W93, W96, W98, W102): [Google's developer documentation style guide](https://developers.google.com/style), chosen because it covers most kinds of text in one place and is kept up to date.
- **Text that an AI wrote or changed**, in addition to Google's guide (W14, W23, W32, W34, W41, W42, W52, W54, W71, W90, W96 to W98): Supabase's skill [`review-the-docs`](https://github.com/supabase/supabase/blob/c30eed96/.agents/skills/review-the-docs/SKILL.md) and its [style guide](https://github.com/supabase/supabase/tree/6cf74b7e20/apps/docs/style-guide), chosen because, of 13 such skills compared, it asks most clearly what the reader loses. Google's guide decides how a sentence is written, Supabase's whether it is needed.
- **Mistakes found in documents**, whose kinds were held against all the criteria and are in W6 to W15, W23, W25, W31, W32, W41, W42, W52, W55, W63 and W90: the studies by Aghajani and others of [2019](https://emadpres.github.io/pdfs/icse2019.pdf) and [2020](https://emadpres.github.io/pdfs/icse2020.pdf), chosen because they start from what went wrong and are peer-reviewed. That of 2019 sorts 878 real cases into 162 kinds, and that of 2020 asks which of them matter. They give no rules for writing, so they contradict none of the others.
- **Steps to follow**, such as installing and updating (W21, W26, W27, W35, W44, W73, W96): Sandia's [Technical Procedures Writer's Guide](https://www.osti.gov/servlets/purl/1761029) (SAND2021-0153), chosen because it is built on what makes people err, and its appendix C lists the traps. It decides what a step has to tell, and Google's guide how it is written. Where Sandia wants a text repeated, Google's guide holds: link to it instead (W42).
- **Skills** (W24, W43, W44, W54, W71, W73, W74, W97, W99): [Anthropic's best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices), chosen because they come from the makers of the format and are kept up to date. For skills they hold over Google's guide: it explains what a reader may not know, while a skill leaves out what an agent knows already.
