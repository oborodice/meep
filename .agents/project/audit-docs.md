# Documents: Meep

What holds here beyond the [audit-docs](../skills/audit-docs/SKILL.md) skill, by its headings. Meep's own criteria are in [criteria/docs.md](criteria/docs.md), and what was left out is in [left-out.md](audit-docs/left-out.md).

## Who reads

- The instructions for installing and updating are INSTALL.md. The public API is `/api/v1`, and its description is `openapi.yml`.
- What the app keeps are memos, and the promises in AGENTS.md are its [hard rules](../../AGENTS.md#hard-rules).

## How to go through it

The first part also has W1 to W4, and the second W5.

Tests already check on every change that relative links and their headings resolve, that every document is linked from another, that the scripts named in `node …` and `npm run …` exist, that the project's files and names that TypeScript examples import exist, that `audit` lists every specialist, and that the items a skill names are in its criteria.

### Running the steps

- The version of Node.js is the one that `mise.toml` names.
- The test for SQL is `worker/audit-docs.integration.test.ts`: `await env.DB.prepare("<query>").all()` after `signIn()` from `worker/test/api.ts`, with `npx vitest run --project worker --reporter=default worker/audit-docs.integration.test.ts`.
- [Running the app](audit/running-the-app.md#build-it) says how to build it for the examples.

### Under each heading

- **What is missing**: for W33, search the comments for words such as "変えると", "変えたら", "消える" and "合わせて変える".
- **Documents against each other**: the rules of AGENTS.md to search for are the hard rules.
- **Where text goes**: for W51, begin with the lines that went stale: they fail it most often.
- **The audit skills**: for W85, the files are `'.agents/skills/criteria/*<viewpoint>.md' .agents/project/criteria/<viewpoint>.md`, and the move to `.agents/skills/criteria/` is a commit that doesn't count. The folders are `src sw shared worker public scripts .github`.

## For a person

1. **Installing** is W2 too: with a Cloudflare account that has no Meep, from the top of INSTALL.md to a memo on a phone.
2. **Updating** is W4 too.
3. **Maintaining** is W4: the logs, a lost device, and a D1 database set back to an earlier time or made anew.
