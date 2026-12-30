# What was left out

What [Docs and wording](../../../docs/REVIEWING.md#docs-and-wording) and [Where text goes](../../../docs/REVIEWING.md#where-text-goes) ask that isn't in the [checklist](checklist.md), and why.

An item is in the checklist when breaking it leads a reader astray, and two people who look would agree that it is broken.

## Asked of a change, not of the whole

These are for the one who writes the text and the one who reviews it. In text that stands, breaking them costs a reader nothing that can be shown:

- **Length of sentences, plain wording, American spelling, bullets or prose, code blocks inside ordered lists**.
- **Size of a section**, whether to split or merge it. A topic that a reader can't find is W34.
- **The style of headings and tables**. A heading that promises something else than its section holds is W34.
- **"Fold it into an existing line"**: how to add a line, not a state of the text.

## Checked by a test

- **Links between documents, their headings, and that something links to each document**: `tests/markdown-links.test.ts`.
- **Whether the project's files and names that an example in TypeScript imports exist**: `tests/markdown-examples.test.ts`. Packages, and what the example uses of `import * as app`, are in the items.
- **Whether a script that is named exists**: `tests/markdown-commands.test.ts`. Whether it does what the text says is in the items.
- **`openapi.yml` as the code generates it**: `worker/v1/openapi.test.ts`. Whether the words are true is W7.
- **Skills**: the name, the link from `.claude/skills/`, that only a person starts an audit, the list of specialists and the numbers of items: `.agents/skills/skills.test.ts`.

## Left to the others

- **UI text**: `audit-usability`. **Test names**: `audit-tests`.
- **Comments about the code beside them**: `audit-refactoring`. Those about something elsewhere are W8.
- **License notices**: `audit-operations`.
- **Commit messages, pull requests, issues and audit records**: they say what was true when they were written, and nobody updates them. Specialists don't read them.
- **Release notes**: written for each release from the merged pull requests. That INSTALL.md sends its reader there is W22.

## Not in the repository's hands

- **What the pages of others say**: only that a link leads to what the text says it does (W12).
