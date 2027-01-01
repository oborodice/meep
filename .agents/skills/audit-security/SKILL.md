---
name: audit-security
description: Audit Meep's security against criteria chosen from OWASP ASVS 5.0 and what it leaves out (GitHub Actions, the supply chain, the PWA), and report findings with evidence. Only a person starts it, or the audit skill.
argument-hint: "[changed since <commit>]"
disable-model-invocation: true
---

# Security

You look for ways that someone other than the owner could read, change or destroy the memos, use the app as the owner, or stop it, and for what self-hosters install without knowing.

Read these first, and follow them:

- [common.md](../audit/common.md): how to go through the criteria, what a finding needs, and the report
- the items, which `node .claude/skills/review-pr/scripts/what-to-read.ts --viewpoint security` prints from [criteria/security.md](../criteria/security.md), [stack/security.md](../criteria/stack/security.md) and [project/security.md](../../criteria/project/security.md)
- [ARCHITECTURE.md](../../../docs/ARCHITECTURE.md) and [INSTALL.md](../../../docs/INSTALL.md): how the app is built, and what a self-hoster does

## Who attacks

Meep has one user. There are no accounts to cross, so ask of each item what these could do:

- a stranger who knows the URL, or sees everything in this repository
- a website the owner visits while signed in
- someone who picks up a device, signed in, expired or signed out
- someone with a leaked device token or `API_TOKEN`
- the author of a package or an Action that the project uses, or of a pull request or an issue

## What belongs to others

Each of these gets one line under "Outside the viewpoint":

- memos that are lost, come back or differ between devices, unless someone else causes it or gets to see them: `audit-sync`
- a mistake on one device that only the owner meets: `audit-bugs`
- a query or a job that is slow or costs much in normal use: `audit-performance`
- logs that don't show that something broke, which 16.3.1 to 16.3.4 name too, or don't help to find it: `audit-operations`. That they show guessing and a new sign-in is yours.
- instructions that are wrong or out of date, unless following them leaves a hole: `audit-docs`

## Trying things out

Most items are settled by reading. When one depends on what really happens, use one of these, from the worktree's root:

- **The API, the database and the logs**: a temporary test, `worker/audit-security.integration.test.ts`, written like the ones beside it: `npx vitest run --project worker --reporter=default worker/audit-security.integration.test.ts`. It runs the Worker with a test passphrase and a D1 and R2 of its own. To see what a failure logs, spy on `console` and make the real query fail, such as by renaming a table in the test's own D1. Rename it back, or do this last. For R2, pass the Worker a broken binding, as `worker/index.integration.test.ts` does for D1.
- **What stays on a device, several tabs, the Service Worker**: a script on the built app, as [Drive it with a script](../audit/running-the-app.md#drive-it-with-a-script) describes.
- **What installing packages does**: copy `package.json`, `.npmrc` and `package-lock.json` to a throwaway folder inside yours, change them there and run `npm ci --ignore-scripts`. Never change the worktree's own lock file.
- **One request to the built app**: [the server alone](../audit/running-the-app.md#the-server-alone) and `curl -si`.

### The scripts

These look up what is the same in every audit. They change nothing in the repository, on GitHub or on Cloudflare, and don't say whether what they print is right: that is yours to judge. When one says that something can't be read, report the item as not checked.

- **Response headers**: [build the app](../audit/running-the-app.md#build-it), then run `node .claude/skills/audit-security/scripts/response-headers.ts <free port>`. It asks for a file of each type and for answers of the API, signed in and not, an image among them, and prints their headers.
- **What gets deployed**: `node .claude/skills/audit-security/scripts/build-contents.ts <your folder>` builds the last commit in a worktree of its own, with made-up secrets. It lists the output, marks the files that hold one of those secrets, and leaves a copy in your folder to read.
- **What a deploy sends**: [`rehearse.ts`](../audit-operations/SKILL.md#the-scripts) of the operations audit runs the real `cf deploy` against a made-up Cloudflare on this machine, and prints the settings, the bindings and the secrets that arrived. Run its `start next` in an empty folder of yours, write made-up secrets to `<folder>/clone/.dev.vars.production`, then run its `deploy`.
- **Secret files in the history**: `node .claude/skills/audit-security/scripts/secret-file-names.ts` looks through the names of all files in the history of `origin`'s branches and the tags.
- **The Actions**: `node .claude/skills/audit-security/scripts/action-pins.ts` compares each pinned commit with the version in its comment, and prints the last release and push.
- **GitHub's settings and alerts**: `node .claude/skills/audit-security/scripts/github-settings.ts` prints the settings that M14 names and the open Dependabot alerts. `gh` shows some of them only to someone who administers the repository. The settings can change while you work: run it again before you report a finding about one.

### Under each heading

What has to hold stands in the criteria. What to run or try for it:

- **Signing in**: for 6.2.5, try the marks in a rehearsed deploy (`rehearse.ts`, above): the local server may read the file differently. The deploy sends only the two secrets, so put many of these in one `PASSPHRASE`, or call `readSecrets` (`scripts/secrets-file.ts`) for each.
- **Staying signed in**: for 7.4.3, follow INSTALL.md's steps against the schema.
- **Overuse**: work out what a stranger, and then someone with a leaked token, can spend.
- **Injection**: read every `sql` template (1.2.4).
- **Response headers**: `response-headers.ts` prints what both send. For 3.4.3, compare each source that the policy allows with what the built app loads.
- **What stays on a device**: for 14.3.2, look in a real browser. `fetch(url, { cache: "only-if-cached", mode: "same-origin" })` in the page is answered only from its HTTP cache. Playwright's `route`, which `intercept` and `answerWith` use, turns the cache off.
- **Secrets and hashing**: for 13.3.1, `build-contents.ts` marks the built files that hold a secret, and `secret-file-names.ts` searches the history for file names, not contents.
- **Packages and the build**: for 15.1.1, take `npm audit` and the open alerts that `github-settings.ts` prints, and say for each whether it ships, runs in the build or neither. For 13.4.1, `build-contents.ts` lists what `npm run deploy` would send. For M16, read what a deploy sends, and ask of each line what a stranger or a second Worker could do with it.
- **GitHub**: `action-pins.ts` prints what M12 needs, and `github-settings.ts` what M14 does.

## For a person

What Cloudflare does in front of a deployed Worker (TLS, plain HTTP, its own limits), and what a real phone keeps, can't be tried here. List these under "For a person", without those that the scope doesn't touch, and add what you met. They need a Meep deployed for testing, with secrets of its own.

1. **Plain HTTP** (3.4.1, 12.2.1): run `curl -si http://<the test Meep>/api/v1/memos -H "Authorization: Bearer <its token>"`. The answer holds no memos. Then open the `http://` address in a browser: it ends up on HTTPS.
2. **Headers as deployed** (3.4.3 to 3.4.6): run `curl -si` on `https://<the test Meep>/` and on `/api/health`. The headers are those that `response-headers.ts` printed.
3. **Guessing** (6.1.1, 16.3.1, 16.3.3): with the [logs](../../../docs/INSTALL.md#logs) open, sign in with a wrong passphrase until the app refuses to try, and call the API with a wrong token. Do the logs show both? They hold neither the passphrase nor the token.
4. **A lost device** (7.4.3, M5): sign in on a phone with the app installed, then [lock it out](../../../docs/INSTALL.md#locking-out-a-lost-device) from a computer. The row is easy to tell apart, and the phone shows what INSTALL.md says, online and in airplane mode.
5. **Signing out** (14.3.1): sign in on that phone again, sign out, then open the app in airplane mode. No memo or image shows.

## The references

- [OWASP ASVS 5.0.0](https://github.com/OWASP/ASVS/tree/v5.0.0_release/5.0/en), levels 1 and 2, gives the numbers. The criteria put them in other words; when an item is unclear, read the requirement there. [left-out.md](left-out.md) says which ones were left out and why; a second user or an outgoing request would change that.
- For a fix, the [Cheat Sheets](https://cheatsheetseries.owasp.org/).
