---
name: audit-security
description: Audit the app's security against criteria chosen from OWASP ASVS 5.0 and GitHub's secure use reference, and for what they leave out (installing packages, the PWA, deploying, coding agents), and report findings with evidence. Only a person starts it, or the audit skill.
argument-hint: "[changed since <commit>]"
disable-model-invocation: true
---

# Security

First read `.agents/project/audit-security.md` in the root of the project, if it exists: it says what holds there beyond this page, such as what the secrets are.

You look for ways that someone other than the owner could read, change or destroy what the app keeps, use the app as the owner, or stop it, and for what those who run a copy install without knowing.

Read these next, and follow them:

- [common.md](../audit/common.md): how to go through the criteria, what a finding needs, and the report
- the items, which `node <skills>/review-pr/scripts/what-to-read.ts --viewpoint security` prints from [criteria/security.md](../criteria/security.md), [stack/security.md](../criteria/stack/security.md) and the project's own criteria
- [stack.md](stack.md), for the tools named there that the project uses
- the project's documents on how the app is built, and on what someone who runs a copy does

## Who attacks

Ask of each item what these could do:

- another user, where the app has more than one
- a stranger who knows the URL, or sees everything in a public repository
- a website the owner visits while signed in
- someone who picks up a device, signed in, expired or signed out
- someone with a leaked token, of a device or of the API
- the author of a package or an Action that the project uses, or of a pull request or an issue

## What belongs to others

Each of these gets one line under "Outside the viewpoint":

- data that is lost, comes back or differs between devices, unless someone else causes it or gets to see it: the project's own viewpoint for this, if it has one
- a mistake on one device that only the owner meets: `audit-bugs`
- a query or a job that is slow or costs much in normal use: `audit-performance`
- logs that don't show that something broke, which 16.3.1 to 16.3.4 name too, or don't help to find it: `audit-operations`. That they show guessing and a new sign-in is yours.
- instructions that are wrong or out of date, unless following them leaves a hole: `audit-docs`

## Trying things out

Most items are settled by reading. When one depends on what really happens, use one of these, from the worktree's root:

- **The API, the database and the logs**: a temporary test of the server, written like the ones beside it, with test secrets, a database and a file storage of its own. To see what a failure logs, spy on `console` and make the real query fail, such as by renaming a table in the test's own database. Rename it back, or do this last. For the file storage, pass the server a broken one.
- **What stays on a device, several tabs, the Service Worker**: a script on the built app, as [Drive it with a script](../audit/running-the-app.md#drive-it-with-a-script) describes.
- **What installing packages does**: copy the files that list and lock the packages, and the package manager's configuration, to a throwaway folder inside yours, change them there and install without running the packages' own scripts, such as with `npm ci --ignore-scripts` or, in a virtual environment made there, `pip install --only-binary :all: -r <file>`. Never change the worktree's own lock file.
- **One request to the built app**: [the server alone](../audit/running-the-app.md#the-server-alone) and `curl -si`.

### The scripts

These look up what is the same in every audit. They change nothing in the repository, on GitHub or on Cloudflare, and don't say whether what they print is right: that is yours to judge. When one says that something can't be read, report the item as not checked.

- **Response headers**: [build the app](../audit/running-the-app.md#build-it), start [the server alone](../audit/running-the-app.md#the-server-alone), and run `node <skills>/audit-security/scripts/response-headers.ts <its URL> <a file that names the answers>`. It asks for the page, for a file of each type and for the answers of the API that the file names, signed in and not, and prints their headers. The file exports a function, as `--help` says. Where the project's file names none, write one in your folder.
- **What gets deployed**: `node <skills>/audit-security/scripts/build-contents.ts <your folder>` builds the last commit in a worktree of its own, with made-up secrets. It lists the output, marks the files that hold one of those secrets, and leaves a copy in your folder to read.
- **What a deploy sends**: a [rehearsal](../audit-operations/SKILL.md#the-scripts) of the deploy, as the operations audit does it, shows the settings, the bindings and the secrets that arrive. Put made-up secrets in it, and run it from the last commit.
- **Secret files in the history**: `node <skills>/audit-security/scripts/secret-file-names.ts` looks through the names of all files in the history of `origin`'s branches and the tags.
- **The Actions**: `node <skills>/audit-security/scripts/action-pins.ts` compares each pinned commit with the version in its comment, and prints the last release and push.
- **GitHub's settings and alerts**: `node <skills>/audit-security/scripts/github-settings.ts` prints the settings that M14 names and the open Dependabot alerts. `gh` shows some of them only to someone who administers the repository. The settings can change while you work: run it again before you report a finding about one.

### Under each heading

What has to hold stands in the criteria. What to run or try for it:

- **Signing in**: for 6.2.5, try the marks in a rehearsed deploy (above): the local server may read the file differently.
- **Staying signed in**: for 7.4.3, follow the documented steps against the database's schema.
- **Overuse**: work out what a stranger, and then someone with a leaked token, can spend.
- **Injection**: read every query written by hand, with Drizzle every `sql` template (1.2.4).
- **Response headers**: `response-headers.ts` prints what both the files and the API send. For 3.4.3, compare each source that the policy allows with what the built app loads.
- **What stays on a device**: for 14.3.2, look in a real browser. `fetch(url, { cache: "only-if-cached", mode: "same-origin" })` in the page is answered only from its HTTP cache. Playwright's `route`, which `intercept` and `answerWith` use, turns the cache off.
- **Secrets and hashing**: for 13.3.1, `build-contents.ts` marks the built files that hold a secret, and `secret-file-names.ts` searches the history for file names, not contents.
- **Packages and the build**: for 15.1.1, take what a check of the packages for known flaws says, such as `npm audit`, `pip-audit` or `cargo audit`, and the open alerts that `github-settings.ts` prints, and say for each whether it ships, runs in the build or neither. For 13.4.1, `build-contents.ts` lists what a deploy would send. For M16, read what a deploy sends, and ask of each line what a stranger or a second Worker could do with it.
- **What an install brings in**: [A77 of `architecture`](../criteria/architecture.md#packages-adding-raising-and-removing-them) is yours, and goes in the line for M7. How long a version waits (A72) belongs to `audit-architecture`. Look up what the package manager can do of A77 at the version that the project uses.
- **GitHub**: `github-settings.ts` prints what M14 needs, and `action-pins.ts` most of what M12 does. For the rest of M12:
  - `gh api "advisories?ecosystem=actions&affects=<owner>/<name>"` prints an Action's published flaws: compare their versions with the pinned one.
  - `gh api "repos/<owner>/<name>/contents/action.yml?ref=<commit>" -H "Accept: application/vnd.github.raw"` prints its `action.yml` at the pinned commit (`action.yaml` in some, and in the Action's own folder when it has one). Each `uses:` there is an Action that it uses in turn: look at that one the same way. With GitHub's lockfile, `.github/workflows/actions.lock` lists them all.

## For a person

What the platform does in front of a deployed app (TLS, plain HTTP, its own limits), and what a real phone keeps, can't be tried here. List these under "For a person", without those that the scope doesn't touch, and add what you met. They need a copy of the app deployed for testing, with secrets of its own.

1. **Plain HTTP** (3.4.1, 12.2.1): run `curl -si http://<the test copy>/<a list in the API> -H "Authorization: Bearer <its token>"`. The answer holds no data. Then open the `http://` address in a browser: it ends up on HTTPS.
2. **Headers as deployed** (3.4.3 to 3.4.6): run `curl -si` on `https://<the test copy>/` and on an address of its API. The headers are those that `response-headers.ts` printed.
3. **Guessing** (6.1.1, 16.3.1, 16.3.3): with the logs open, sign in with a wrong password until the app refuses to try, and call the API with a wrong token. Do the logs show both? They hold neither the password nor the token.
4. **A lost device** (7.4.3, M5): sign in on a phone with the app installed, then lock it out from a computer as the instructions say. The device is easy to tell apart, and the phone shows what the instructions say, online and in airplane mode.
5. **Signing out** (14.3.1): sign in on that phone again, sign out, then open the app in airplane mode. Nothing that the app keeps shows.

## The references

- **The app and its server**: [OWASP ASVS 5.0.0](https://github.com/OWASP/ASVS/tree/v5.0.0_release/5.0/en), levels 1 and 2, which gives the numbers. It was chosen because each of its requirements can be verified with a pass or a fail. Level 1 is the minimum, and of level 2 ASVS says that "most applications should be striving to achieve this level". Level 3 isn't taken as a whole: it is for showing the highest level of security, mostly defense in depth. Three items ask something of it: M2 (14.2.8), 11.2.1 (11.2.4) and 15.1.2 (15.2.4). The criteria put the requirements in other words; when an item is unclear, read the requirement there.
- **Risks that ASVS doesn't ask about at these levels** (M1, M7, M8): OWASP's [Top 10:2025](https://owasp.org/Top10/2025/) and [API Security Top 10 of 2023](https://owasp.org/API-Security/editions/2023/en/0x11-t10/). They only fill gaps, since both are written to make people aware of risks, not as requirements to verify.
- **Workflows** (M9 to M14): GitHub's [secure use reference](https://docs.github.com/en/actions/reference/security/secure-use), chosen because it is by the maker, and ASVS leaves out how an app is built in CI. It has no versions: read it anew in each run.
- [left-out.md](left-out.md) says what was left out of ASVS and of GitHub's reference, and why. What a guide on a single tool adds stands in [stack.md](stack.md).
- For a fix, OWASP's [Cheat Sheets](https://cheatsheetseries.owasp.org/), since ASVS leaves to them how a requirement is met.
