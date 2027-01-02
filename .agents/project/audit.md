# Audit: Meep

What holds here beyond the [entry of the audits](../skills/audit/SKILL.md) and the [rules for every specialist](../skills/audit/common.md). How to build and use the app is on [a page of its own](audit/running-the-app.md).

## For everyone who looks for problems

- **What never runs for real** includes `deploy.ts` and `update.ts` (`npm run deploy`, `npm run update`). The stand-in for the shell is `fakeShell` (`scripts/test/fake-shell.ts`, for the script of a skill other than `audit-sync` `working-rules/scripts/test/fake-shell.ts`). `rehearse.ts` of [audit-operations](audit-operations.md#the-scripts) tries a deploy or an update without an account.
- **Cloudflare's command line**, `cf` in the skills, is run as `npx cf`.
- **The local data** is `.cloudflare/state/`.
- **Secrets and rules**: [Secrets](../../AGENTS.md#secrets) and the [hard rules](../../AGENTS.md#hard-rules) of AGENTS.md apply.
- **Taking a change back**: `git status` leaves out what git ignores: delete an `app.config.local.ts` that you made, `.vitest/` and `.cloudflare/` too. In a checkout that someone develops in, leave `.vitest/` and `.cloudflare/state/`.
- **Severity**: a copy of the app is a Meep. One person uses it, and those who run one are self-hosters.

## For the entry

- **The viewpoints** have one more, which stands between `security` and `tests` in the list:
  - `sync`: failed requests, and several devices, tabs and versions
- **Asking whether `changed` is enough** (step 1): one audit of the same code took about 990,000 tokens and led to four comments.
