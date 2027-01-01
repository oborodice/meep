# What was left out

What isn't asked of the text that stands, or isn't in the criteria ([general](../criteria/docs.md), [stack](../criteria/stack/docs.md) and [project](../../criteria/project/docs.md)), and why.

[Where rules go](../working-rules/where-rules-go.md#leaving-a-rule-out-of-an-audit) says which reasons count.

## Can't be asked of text that stands

- **Whether a change lost something** (W91): compares the text before and after it. What is missing now is W31 to W33.
- **Whether an existing line could have taken in a new one** (W51): shows when the line is added. Two lines that say the same are W42.

## Checked by a test

- **Links between documents, their headings, and that something links to each document**: `tests/markdown-links.test.ts`.
- **Whether the project's files and names that an example in TypeScript imports exist**: `tests/markdown-examples.test.ts`. Packages, and what the example uses of `import * as app`, are in the items.
- **Whether a script that is named exists**: `tests/markdown-commands.test.ts`. Whether it does what the text says is in the items.
- **`openapi.yml` as the code generates it**: `worker/v1/openapi.test.ts`. Whether the words are true is W7.
- **Skills and criteria**: the name, the link from `.claude/skills/`, that a command names a skill's script from `<skills>`, that only a person starts an audit, the list of specialists, the numbers of items, that those in `stack/` and `project/` name their tools or Meep, that no text stands where nothing prints it or after the items of its heading, that a mark for the audits stands where it counts and has a reason, and that no other skill holds numbered rules of its own: `.agents/skills/skills.test.ts`. Whether that reason holds, and whether a skill holds a rule without a number, is W56.

## Left to the others

- **UI text**: `audit-usability` (U1 to U14). **Test names**: `audit-tests` (T34, T91).
- **Comments about the code beside them**: `audit-refactoring` (C40 to C46). Those about something elsewhere are W8.
- **License notices**: `audit-operations` (K121 to K127).
- **Commit messages, pull requests, issues and audit records**: they say what was true when they were written, and nobody updates them. Specialists read them only where [Bounds](../audit/common.md#bounds) says so.
- **Release notes**: written for each release from the merged pull requests. That INSTALL.md sends its reader there is W22.

## Not in the repository's hands

- **What the pages of others say**: only that a link leads to what the text says it does (W12).
