# Security: Meep

What holds here beyond the [audit-security](../skills/audit-security/SKILL.md) skill, by its headings. Meep's own criteria are in [criteria/security.md](criteria/security.md), and what was left out is in [left-out.md](audit-security/left-out.md). The documents to read first are [ARCHITECTURE.md](../../docs/ARCHITECTURE.md) and [INSTALL.md](../../docs/INSTALL.md), which says what a self-hoster does.

## Who attacks

Meep has one user, so there are no accounts to cross. What it keeps are memos. The tokens are a device's and `API_TOKEN`.

## What belongs to others

Memos that are lost, come back or differ between devices belong to `audit-sync`.

## Trying things out

- **The API, the database and the logs**: the test is `worker/audit-security.integration.test.ts`, which runs the Worker with a test passphrase and a D1 and R2 of its own: `npx vitest run --project worker --reporter=default worker/audit-security.integration.test.ts`. For a broken R2, pass the Worker a broken binding, as `worker/index.integration.test.ts` does for D1.
- **What installing packages does**: the files are `package.json`, `package-lock.json` and `.npmrc`.

### The scripts

- **Response headers**, and one request to the built app: [Running the app](audit/running-the-app.md#build-it) says how to build Meep and start [the server alone](audit/running-the-app.md#the-server-alone). The file that names the answers is [`.agents/project/audit-security/scripts/answers.ts`](audit-security/scripts/answers.ts): it signs in and stores an image first.
- **What a deploy sends**: [`rehearse.ts`](audit-operations.md#the-scripts) runs the real `cf deploy` against a made-up Cloudflare on this machine, and prints what arrived. Run its `start next` in an empty folder of yours, write made-up secrets to `<folder>/clone/.dev.vars.production`, then run its `deploy`.

### Under each heading

- **Injection**: with Drizzle, the queries written by hand are the `sql` templates.
- **Signing in**: the deploy sends only the two secrets, so for 6.2.5 put many of the marks in one `PASSPHRASE`, or call `readSecrets` (`scripts/secrets-file.ts`) for each.
- **Staying signed in**: the steps for 7.4.3 are [INSTALL.md's](../../docs/INSTALL.md#locking-out-a-lost-device).

## For a person

- **Plain HTTP**: the list in the API is `/api/v1/memos`.
- **Headers as deployed**: the address of the API is `/api/health`.
- **Guessing**: INSTALL.md says how to open the [logs](../../docs/INSTALL.md#logs).
- **A lost device**: INSTALL.md says how to [lock it out](../../docs/INSTALL.md#locking-out-a-lost-device). The device is a row there.
- **Signing out**: no memo or image shows.
