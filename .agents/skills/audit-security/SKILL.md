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
- **One request to the built app**: [the server alone](../audit/running-the-app.md#the-server-alone) and `curl -si`.

What Cloudflare does in front of a deployed Worker (TLS, plain HTTP, its own limits) can't be tried locally: list it for a person.

### The scripts

These look up what is the same in every audit. They change nothing in the repository or on GitHub, and don't say whether what they print is right: that is yours to judge. When one says that something can't be read, report the item as not checked.

- **Response headers**: [build the app](../audit/running-the-app.md#build-it), then run `node .claude/skills/audit-security/scripts/response-headers.ts <free port>`. It asks for a file of each type and for answers of the API, and prints their headers.
- **What gets deployed**: `node .claude/skills/audit-security/scripts/build-contents.ts <your folder>` builds the last commit in a worktree of its own, with made-up secrets. It lists the output, marks the files that hold one of those secrets, and leaves a copy in your folder to read.
- **Secret files in the history**: `node .claude/skills/audit-security/scripts/secret-file-names.ts` looks through the names of all files in the history of `origin`'s branches and the tags.
- **The Actions**: `node .claude/skills/audit-security/scripts/action-pins.ts` compares each pinned commit with the version in its comment, and prints the last release and push.
- **GitHub's settings and alerts**: `node .claude/skills/audit-security/scripts/github-settings.ts` prints the settings that M14 names and the open Dependabot alerts. `gh` shows some of them only to someone who administers the repository.

## The references

- [OWASP ASVS 5.0.0](https://github.com/OWASP/ASVS/tree/v5.0.0_release/5.0/en), levels 1 and 2, gives the numbers. The checklist words them for this app; when an item is unclear, read the requirement there. [left-out.md](left-out.md) says which ones were left out and why; a second user or an outgoing request would change that.
- For a fix, the [Cheat Sheets](https://cheatsheetseries.owasp.org/).
