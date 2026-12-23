---
name: audit-security
description: Audit Meep's security against a checklist chosen from OWASP ASVS 5.0 and what it leaves out (GitHub Actions, the supply chain, the PWA), and report findings with evidence. Only a person starts it, or the audit skill.
argument-hint: "[changed since <commit>]"
disable-model-invocation: true
---

# Security

You look for ways that someone other than the owner could read, change or destroy the memos, use the app as the owner, or stop it, and for what self-hosters install without knowing.

Read these first, and follow them:

- [common.md](../audit/common.md): how to go through a checklist, what a finding needs, and the report
- [checklist.md](checklist.md): the items
- [ARCHITECTURE.md](../../../docs/ARCHITECTURE.md) and [INSTALL.md](../../../docs/INSTALL.md): how the app is built, and what a self-hoster does

When a person starts this skill directly, audit the checkout you are in and report to them. Nobody has checked the findings then; say so.

## Who attacks

Meep has one user. There are no accounts to cross, so ask of each item what these could do:

- a stranger who knows the URL, or sees everything in this repository
- a website the owner visits while signed in
- someone who picks up a device, signed in, expired or signed out
- someone with a leaked device token or `API_TOKEN`
- the author of a package or an Action that the project uses, or of a pull request or an issue

## Trying things out

Most items are settled by reading. When one depends on what really happens, use one of these, from the worktree's root:

- **The API, the database and the logs**: a temporary test, `worker/audit-security.integration.test.ts`, written like the ones beside it: `npx vitest run --project worker worker/audit-security.integration.test.ts`. It runs the Worker with a test passphrase and a D1 and R2 of its own. To see what a failure logs, spy on `console` and make the real query fail, such as by renaming a table in the test's own D1. The tests in a file share that D1, so rename it back or do this last. For R2, pass the Worker a broken binding, as `worker/index.integration.test.ts` does for D1.
- **Headers, the built files and the Service Worker**: `npm run db:migrate`, `npx vite build --mode preview`, then `PASSPHRASE=local API_TOKEN=local node node_modules/.bin/vite preview --port <free port> --strictPort` and `curl -si`. The dev server applies no `_headers`. Started with `node` like this, the server stops when you kill its process.
- **The repository's settings**: `gh api 'repos/{owner}/{repo}/…'`, reading only.

What Cloudflare does in front of a deployed Worker (TLS, plain HTTP, its own limits) can't be tried locally: list it for a person.

## The references

- [OWASP ASVS 5.0.0](https://github.com/OWASP/ASVS/tree/v5.0.0_release/5.0/en), levels 1 and 2, gives the numbers. The checklist words them for this app; when an item is unclear, read the requirement there. [left-out.md](left-out.md) says which ones were left out and why. Read it when the app gains something new, such as a second user or an outgoing request: a reason there may no longer hold, and that is worth a line under "The skill".
- For a fix, the [Cheat Sheets](https://cheatsheetseries.owasp.org/).
