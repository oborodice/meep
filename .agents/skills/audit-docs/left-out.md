# What was left out

First read `.agents/project/audit-docs/left-out.md` in the root of the project, if it exists: it says what was left out there beyond this page.

What isn't asked of the text that stands, or isn't in the criteria ([general](../criteria/docs.md) and [stack](../criteria/stack/docs.md)), and why.

[Where rules go](../working-rules/where-rules-go.md#leaving-a-rule-out-of-an-audit) says which reasons count.

## Can't be asked of text that stands

- **Whether a change lost something** (W91): compares the text before and after it. What is missing now is W31 to W33.
- **Whether an existing line could have taken in a new one** (W51): shows when the line is added. Two lines that say the same are W42.

## Left to the others

- **UI text**: `audit-usability` (U1 to U14). **Test names**: `audit-tests` (T34, T91).
- **Comments about the code beside them**: `audit-refactoring` (C40 to C46). Those about something elsewhere are W8.
- **License notices**: `audit-operations` (K121 to K127).
- **Commit messages, pull requests, issues and audit records**: they say what was true when they were written, and nobody updates them. Specialists read them only where [Bounds](../audit/common.md#bounds) says so.
- **Release notes**: written for each release from the merged pull requests. That the instructions for an update send their reader there is W22.

## Not in the repository's hands

- **What the pages of others say**: only that a link leads to what the text says it does (W12).
