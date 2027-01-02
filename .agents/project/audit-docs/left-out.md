# What was left out: Meep

What was left out here beyond [the skill's page](../../skills/audit-docs/left-out.md).

## Checked by a test

- **Links between documents, their headings, and that something links to each document**: `tests/markdown-links.test.ts`.
- **Whether the project's files and names that an example in TypeScript imports exist**: `tests/markdown-examples.test.ts`. Packages, and what the example uses of `import * as app`, are in the items.
- **Whether a script that is named exists**: `tests/markdown-commands.test.ts`. Whether it does what the text says is in the items.
- **`openapi.yml` as the code generates it**: `worker/v1/openapi.test.ts`. Whether the words are true is W7.
- **The form of Markdown, such as a heading that skips a level or a paragraph that is too long**: `npm run lint`. Whether the text reads well is in the items.
- **Skills and criteria**: what `.agents/skills/skills.test.ts` and `.agents/sides.test.ts` check:
  - **Skills**: the name, the link from `.claude/skills/`, that a command names a skill's script from `<skills>`, that only a person starts an audit, the list of specialists, and that no other skill holds numbered rules of its own.
  - **Criteria**: the numbers of items, that those of the stack's skill and of `project/` name their tools or Meep, that no text stands where nothing prints it or after the items of its heading, and that a mark for the audits stands where it counts and has a reason. Whether that reason holds, and whether a skill holds a rule without a number, is W56.

## Not in use

- **Notes on what is deprecated in the API's description**: nothing in `/api/v1` is.
