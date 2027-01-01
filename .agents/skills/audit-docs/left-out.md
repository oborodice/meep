# What was left out

First read `.agents/project/audit-docs/left-out.md` in the root of the project, if it exists: it says what was left out there beyond this page.

What isn't asked of the text that stands, or isn't in the criteria ([general](../criteria/docs.md) and [stack](../criteria/stack/docs.md)), and why.

[Where rules go](../working-rules/where-rules-go.md#leaving-a-rule-out-of-an-audit) says which reasons count for the project's own rules. When a reader would miss, misread or look in vain for something without it, what another reference asks is in the criteria.

## Can't be asked of text that stands

- **Whether a change lost something** (W91): compares the text before and after it. What is missing now is W31 to W33.
- **Whether an existing line could have taken in a new one** (W51): shows when the line is added. Two lines that say the same are W42.

## Left to the others

- **UI text**: `audit-usability` (U1 to U14). **Test names**: `audit-tests` (T34, T91).
- **Comments about the code beside them**: `audit-refactoring` (C40 to C46). Those about something elsewhere are W8.
- **License notices**: `audit-operations` (K121 to K127).
- **Commit messages, pull requests, issues and audit records**: they say what was true when they were written, and nobody updates them. Specialists read them only where [Bounds](../audit/common.md#bounds) says so.
- **Release notes**: written for each release from the merged pull requests. That the instructions for an update send their reader there is W22.

## Diátaxis

Read on 2027-01-02.

- **Four kinds of documents, kept apart**: the documents are divided by who needs them, and when (W52). Of what mixing them does wrong, W96 asks about one thing: background between the steps that someone follows.
- **Tutorials, and explanation as a kind of its own**: that a document doesn't exist is no finding. What is missing is W31 to W33.
- **Steps written from what the reader wants, titles that say what a guide shows, choices by condition**: W52, W34 and W35.
- **Deep quality, such as flow and beauty**: two readers wouldn't agree on it.

## Google's developer documentation style guide

Compared on 2027-01-02 from a summary that another agent made of its highlights and its pages on lists, paragraphs, procedures, link texts, timeless documentation and tables.

- **No "now", "new" or "soon", no plans**: W54 asks whether the statement holds, and forbids no word.
- **Changes told with their version**: the documents say what holds today; what changed stands in the release notes.
- **What is needed beforehand**: W21 for setting up, W24 for the skills.
- **One way to do a task, and who acts**: W44, where a reader can't tell which way to take or who has to act.
- **At most five or six sentences in a paragraph**: a number says nothing about whether a paragraph can be used. W96 asks for one subject.
- **An optional step says so first**: W35, as for any condition.
- **Whether a list is complete**: the text alone doesn't show it. Where a list leaves out what a reader needs, W31 to W33 ask for it.
- **How a step or a list is introduced and worded** (an imperative, the place before the action, the goal before both, a whole sentence before it): taste, where it can be followed.
- **Link texts that differ, begin with the important words, give a reason to follow them or warn of a download**: a wrong click costs little. Whether the target holds what the text promises is W15. Generic texts and bare addresses are the linter's.
- **No "above" or "below"**: the reader finds the place on the same page.
- **When a table is right, where it may stand, and how its rows, cells and headings are made; no list of one item**: taste.

## Google's Markdown style guide and markdownlint

Read on 2027-01-02.

- **How Markdown is written** (levels and spaces of headings, markers, fences, the language of a code block, bare addresses, empty links, "here" as the text of a link, text alternatives, HTML in place of Markdown): a linter with the rules of markdownlint settles it on every change. Where a project has none, a reader of the page sees most of it at once.
- **Lines of 80 characters, explicit targets for headings, links from the root, reference links, a table of contents**: they help whoever edits the source, or a site without an outline of its own.
- **Code blocks within lists**: W93 rules them out in ordered lists, where one that isn't indented right ends the list and starts the numbers anew.
- **The same heading twice in one document**: fine where the heading above tells them apart.
- **Tables only for data with two dimensions**: which form is better is mostly taste. That tables are alike is W34.

## Lists

Microsoft's page, read on 2027-01-02 in its source on GitHub, which is of 2018, and the present one from another agent's summary. Google's page is under its style guide.

- **Two to seven items, at most three levels, and all of one form**: a number says nothing about whether a list can be used, and uneven items are still understood.
- **Capitals and periods at the ends, a sentence that the items complete**: taste, or for texts that are translated.
- **Numbers for an order, bullets for the rest, and a list whose purpose is clear**: W93 and W34.

## Text written by an AI

humanizer, read on 2027-01-02 at version 5.0.2, and Wikipedia's Signs of AI writing, compared on the same day from another agent's summary. That agent read the first part of the page in full, the middle only as a summary, and the last third not at all.

- **Words, dashes, curly quotation marks, hyphens, groups of three, "not X but Y", sentences that begin alike**: they may give away who wrote a text, but don't mislead its reader. Where they carry nothing, W97 finds them.
- **Title case, emoji, much bold, bullets that begin with a bold heading, stock phrases of a chat**: looks, apart from bold on every other phrase (W97). A phrase that says nothing is W97 too.
- **A relation left vague ("associated with"), padding about attention, hedges, experts without a name**: W35, W97 and W98.
- **A writer's voice and rhythm**: documents need none.
- **The passive**: a finding only where the reader can't tell who has to act (W44).

## Anthropic's best practices for skills

Read on 2027-01-02.

- **At most 500 lines, a table of contents from 100 lines on, links only one level deep**: they guard against files that are read in part. The skills lead to a page at the step that needs it, and say to read it.
- **Names in the form "processing-pdfs", descriptions in the third person**: taste, as long as those of one project are alike.
- **How much freedom a step leaves, checklists to copy, loops of checking and fixing, examples of input and output**: ways to write a skill. Whether one leads an agent to good work shows in a trial, not in reading.
- **One way by default, with the exception named; what an agent knows already left out; no dates that go stale; one term for a thing; a script for what is always the same**: W44, W97, W54, W43 and W74.
- **How scripts handle errors and explain their numbers**: the criteria on code.
- **Trying a skill on agents**: the [smoke test](../smoke-test/SKILL.md).

## Not in the repository's hands

- **What the pages of others say**: only that a link leads to what the text says it does (W12).
