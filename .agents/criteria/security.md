# Security

The numbers are requirements of [OWASP ASVS 5.0.0](https://github.com/OWASP/ASVS/tree/v5.0.0_release/5.0/en), levels 1 and 2. Those that begin with `M` are Meep's own, for what ASVS doesn't ask; each says in brackets, or above its group, where it comes from or what it is about. Where the text says who is allowed or what is right, it is the reference's view: Meep may differ on purpose, and that difference is what to report.

## Signing in

`worker/app/auth.ts`, `worker/app/sign-in-throttle.ts`, `worker/app/source-key.ts`, `src/lib/auth/`, and what INSTALL.md says about the two secrets.

- **6.1.1, 6.3.1**: Guessing the passphrase is slowed enough for one that a person would choose. Work out how many tries a day get through, from one address and from many. Then the other side: what a stranger can do with wrong tries to keep the owner out, and for how long.
- **2.3.4**: Tries sent at the same moment can't get past the count.
- **4.1.3, 15.3.4**: The address that is counted comes from something only Cloudflare sets. Try IPv6 forms, a missing header and one sent by the client.
- **6.2.1, 6.2.4, 6.2.12**: A short, common or leaked passphrase is refused, or the self-hoster is at least warned where they set it. The same for `API_TOKEN` and for guesses at it.
- **6.3.2, 13.2.3**: Nothing deploys with the example values of `.dev.vars.example`, or with an empty secret that lets everyone in.
- **6.2.5, 6.2.8, 6.2.9**: Any characters and at least 64 of them work, and the passphrase is compared exactly as typed: nothing trims, cuts or changes it on the way, from `.dev.vars.production` to the comparison. Try every ASCII punctuation mark, alone, in pairs and before letters, in a [rehearsed deploy](../skills/audit-security/SKILL.md#the-scripts): the local server may read the file differently. The deploy sends only the two secrets, so put many of these in one `PASSPHRASE`, or call `readSecrets` (`scripts/secrets-file.ts`) for each. Values that stop the deploy with a message, such as one with `\$`, are refused on purpose.
- **6.2.6, 6.2.7**: The field hides what is typed, and pasting and password managers work.
- **6.2.2, 6.4.3**: INSTALL.md says how to change either secret, or replace a forgotten one, and what that does to signed-in devices.
- **6.3.3**: One factor is all it takes. The reference asks for two, or a written reason with what makes up for it.
- **6.1.3, 6.3.4**: The passphrase and `API_TOKEN` are the only ways in, both documented, and neither opens what belongs to the other. Look for a third: a route, a debug page, a preview.
- **M1** (API Security Top 10, API2 and API5): What someone with `API_TOKEN` can do is as little as the outside tools need, and the self-hoster can tell that it leaked and replace it.

## Staying signed in

The device token: `worker/app/auth.ts`, the `devices` table, `src/lib/auth/`.

- **7.2.1, 7.2.2, 7.2.3, 11.5.1, 11.2.3**: The token is made on the server for each sign-in, from a secure random source with at least 128 bits, and checked there on every request. No other value that must not be guessed comes from a UUID, a time or `Math.random`.
- **7.2.4**: Signing in gives a new token and ends the one the device had.
- **7.1.1, 7.3.1, 7.3.2**: A token ends after a time without use, and also at some age however much it is used. INSTALL.md tells the self-hoster both, or why one is missing.
- **7.1.2**: How many devices can be signed in is a decision that is written down.
- **7.4.1**: After signing out or expiring, the token is refused everywhere, also when the request races with the sign-out or comes from the Service Worker.
- **7.4.3, 7.4.5, 7.5.2**: The owner can see what is signed in and end one device or all of them, also after changing the passphrase. Follow INSTALL.md's steps against the schema: do the queries work, and is it enough to recognize a device?
- **7.4.4**: Signing out is easy to find wherever the app is signed in.
- **3.3.1, 3.3.2, 3.3.3, 3.3.4**: The cookie is `Secure`, `HttpOnly` and `SameSite`, never appears in a response body, and has the `__Host-` prefix. The same settings hold where it is renewed and removed. [Its name can't change](../../AGENTS.md#hard-rules) without signing everyone out.

## What a request may do

`worker/index.ts`, `worker/app/`, `worker/v1/`.

- **8.2.1, 8.3.1**: Every route but signing in, signing out and the health check needs the device token or `API_TOKEN`, enforced in the Worker. Read the order in which the middleware and routes are registered, and try an odd path or method: a trailing slash, doubled slashes, capitals, `HEAD`, `OPTIONS`.
- **8.2.2, 8.2.3, 15.3.1**: Each response holds only what its caller needs: nothing in the trash or deleted through `/api/v1`, no internal columns, no contents behind a deletion mark.
- **15.3.3, 2.2.3**: A request changes only the fields meant to be changed, and combinations are checked: what `changed` names, a category that is gone, an ID that exists already, the same image in two memos.
- **2.2.1, 2.2.2, 1.4.2, 15.3.5**: Every parameter, query, header and body is checked in the Worker for type, length and range, whatever the app checked before. Try the largest integer, a date far in the future, an empty body, lone surrogates and a NUL.
- **2.3.2**: The limits the app shows (length, images per memo, image size) are enforced by the Worker, also for a request that the app didn't make.
- **15.3.7**: A parameter or header that comes twice is read one way only, by the check and by the code after it.
- **2.3.3**: What belongs together is written together: a failure halfway leaves no half-signed-in device, no count without its try, no memo without its `seq`.
- **16.5.2, 16.5.3**: When D1 or R2 fails or a secret is missing, the answer is a refusal, never access.
- **3.5.1, 3.5.2, 3.5.3**: Another website can't make the owner's browser change something: signing in and out included, with a form, a `text/plain` body or a link. No `GET` changes data that matters.
- **3.4.2**: No response lets another origin read it.
- **13.4.5**: What answers without signing in (the health check, the published API reference) is there on purpose and says nothing of use to a stranger.

## Overuse

- **2.4.1, 15.2.2**: Work out what a stranger, and then someone with a leaked token, can spend of the free plan's daily limits with cheap requests: D1 rows, R2 operations and storage, CPU time. Look for work done before the caller is known, and for what such requests leave behind that never gets deleted.
- **5.2.1**: An upload is refused by size before it is all in memory, also when it lies about its length or gives none.

## Injection

- **1.2.4**: Values reach SQL only as parameters. Read every `sql` template and every JSON path built from a string.
- **1.1.1, 1.2.2**: IDs put in a path are encoded, and decoded once. A link in a memo opens only as `http` or `https`, and shows where it goes: look at a name before `@`, and letters that look alike.
- **1.1.2, 1.2.1, 1.2.3, 3.2.2**: Memo text, category names and file names reach the page as text: no `{@html}`, no `innerHTML`, no attribute or style built from them. The same for the values the build writes into `index.html`, the manifest and the scripts.
- **1.3.2**: Nothing runs a string as code.
- **1.5.2, 15.3.6**: Outside JSON is checked against a shape before use, and its keys never become the keys of a plain object that is looked up or merged.
- **1.2.5**: The scripts in `scripts/` and `.agents/` pass outside values (a tag, a branch name, what `gh` returns) to commands as separate arguments, never through a shell, and not where a leading `-` would make an option of them.
- **1.3.6, 13.2.4, 13.2.5**: The Worker sends no request to an address that a request can choose, and the page loads nothing from outside.

## Images

`src/lib/images/`, `worker/app/images.ts`, `worker/image-cleanup.ts`.

- **5.2.2, 1.3.4**: Only WebP is stored, judged by the contents and not by what the sender says; SVG and HTML are refused. Try a file that starts like WebP and goes on as something else, and open it as a page of its own.
- **3.2.1**: An image or an API answer opened directly in the browser can't run as a page.
- **5.3.2**: Where an image is stored comes from checked values only, and nobody can replace an image that exists.
- **5.4.1**: No file name from outside is kept or used for a download.
- **M2** (location in photos): No path sends or stores the original file instead of the [redrawn](../../docs/ARCHITECTURE.md#client-data-and-sync) one: try a small image, a WebP, a pasted and a dropped one, and one that can't be redrawn.

## Response headers

`public/_headers` covers the files, `worker/index.ts` the API; errors too. [`response-headers.ts`](../skills/audit-security/scripts/response-headers.ts) prints what both send.

- **3.4.1, 4.1.2, 12.2.1**: The app stays on HTTPS: a `Strict-Transport-Security` header of a year or more, and no answer to a token sent over plain HTTP.
- **3.4.3**: The Content Security Policy lets through only what the app uses. Compare each source it allows with what the built app loads.
- **3.4.4, 3.4.5, 3.4.6**: Every response, also a 404 and an API answer, has `nosniff`, a referrer policy and `frame-ancestors`.
- **4.1.1**: The content type matches what is sent, with a charset for text.

## What stays on a device

`shared/db/`, `src/lib/auth/`, `src/lib/sync/`, `sw/`.

- **14.3.1**: Signing out leaves nothing of the memos: IndexedDB, caches, `localStorage`, other tabs, and what a tab still holds in memory. Go through each way it can stop halfway (offline, a blocked delete, unsent changes) and what the owner is told.
- **14.3.2, 14.2.2**: Every response with the owner's data tells browsers and caches not to keep it. Then look in a real browser: after signing out, its HTTP cache holds none of them. `fetch(url, { cache: "only-if-cached", mode: "same-origin" })` in the page is answered only from that cache. Playwright's `route`, which `intercept` and `answerWith` use, turns the cache off.
- **14.3.3**: The device keeps memos and images unencrypted, which the app needs offline. Nothing else sensitive is there: no passphrase, no token that a script can read.
- **3.5.5**: What arrives through `postMessage` or a `BroadcastChannel` is checked, and the worst it can do is harmless.
- **M3** (PWA, the Service Worker): Its caches hold only the app's own files from the build: no answer from `/api/`, and no page or script that something else put there.
- **M4** (PWA, several tabs): After one tab signs out, no other tab, waiting request or Service Worker (woken by Background Sync, or by a tab that closes) writes the memos back or sends what was queued.
- **M5** (PWA, a lost device): What someone holding the device sees after the token was removed or ran out, online and offline, is what INSTALL.md says.
- **M6** (PWA, updates): A release with a security fix reaches devices that have the app installed: how long can an old version go on, and does the owner learn that there is a new one?

## Secrets and hashing

- **13.3.1, 13.3.2**: The two secrets are only where they are needed: not in the repository or its history, the built files, the logs, a command's arguments or CI. [`build-contents.ts`](../skills/audit-security/scripts/build-contents.ts) marks the built files that hold a secret, and [`secret-file-names.ts`](../skills/audit-security/scripts/secret-file-names.ts) searches the history for file names, not contents.
- **11.2.1, 11.4.1, 11.4.3**: Hashing, random values and comparing secrets use the platform's functions, with SHA-256 or stronger, and take the same time whatever is sent.
- **11.4.2**: How the passphrase is kept. The reference asks for a slow password hash; Meep has it as a Worker secret. Say who can read it and what it would take to turn it into a sign-in.
- **14.2.1**: No secret and no memo text is in a URL.

## Errors and logs

- **16.5.1**: An error answer says nothing about the inside: no query, stack or name of a binding.
- **16.2.5**: The logs hold no token and nothing that [ARCHITECTURE.md](../../docs/ARCHITECTURE.md#server) keeps out of them, whatever goes wrong. Make things fail and read everything that is logged.
- **1.3.10, 16.4.1**: What a stranger sends can't forge a log line or act as a format string.
- **16.3.1, 16.3.2, 16.3.3, 16.3.4, 16.2.1**: From what the Worker logs and Cloudflare adds, the owner could see that someone is guessing the passphrase or the token, that a new device signed in, and that something broke.

## What leaves the app, and what is deleted

- **14.2.3**: Memos, images and the app's address go to nobody else: links, sharing, fonts, the published API reference.
- **14.2.4**: What the owner deletes is gone when the app says so: the memo in D1, its images in R2 and on every device. Follow one memo through the trash and one image that was taken off.

## Packages and the build

- **15.1.1, 15.2.1**: No package has a known flaw that Meep can reach: `npm audit`, and the open alerts that [`github-settings.ts`](../skills/audit-security/scripts/github-settings.ts) prints. Say for each whether it ships, runs in the build or neither. A security fix [doesn't wait](../../docs/DEPENDENCIES.md#adding-a-package), and what is [left waiting](../../docs/DEPENDENCIES.md#updating) still has a reason.
- **15.1.2**: `package-lock.json` pins every package to the npm registry with a hash, which `tests/package-lock.test.ts` checks on every change: see that it still looks at every entry, and whether what it accepts is still right. What ships is under `dependencies`.
- **13.4.1, 13.4.2, 15.2.3**: Only the built app is deployed: [`build-contents.ts`](../skills/audit-security/scripts/build-contents.ts) lists what `npm run deploy` would send. Look for source maps among the files that are served (`assets/`), tests, development code and anything from the working folder.
- **M16** (what a deploy sends): The settings, bindings and secrets that arrive at Cloudflare open nothing beyond the app. Read [what a deploy sends](../skills/audit-security/SKILL.md#the-scripts), and ask of each line what a stranger or a second Worker could do with it: every address under which the app answers, a secret sent as plain text, a binding that no code uses, and what Cloudflare chooses by itself for what isn't sent. What was once set and is gone from `cloudflare.config.ts` doesn't stay behind.
- **M7** (Top 10:2025, A03): What runs on a self-hoster's machine during `npm ci` and `npm run deploy`, next to their Cloudflare login and both secrets: install scripts, downloads without a hash, configuration that is run as code.
- **M8** (Top 10:2025, A08): What a self-hoster checks out is what was released: who can move a tag, and would `npm run update` notice?

## GitHub

`.github/`, and the repository's settings. From GitHub's [secure use reference](https://docs.github.com/en/actions/reference/security/secure-use).

- **M9**: No workflow runs code or uses files from a stranger's pull request with a token that can write or with a secret: look for `pull_request_target`, `workflow_run`, `issue_comment`, shared caches and artifacts.
- **M10**: Each job's token has only what it needs, and doesn't stay where a later step can read it.
- **M11**: No `${{ }}` with a value that a stranger can set (a title, a branch name, a body) is inside a `run:` or a script.
- **M12** ([CODE.md](../../docs/CODE.md#conventions)): The commit that each Action is pinned to belongs to its own repository, is the version that the comment says, and is still maintained: see what [`action-pins.ts`](../skills/audit-security/scripts/action-pins.ts) prints. The tools that workflows download are pinned too.
- **M13**: What reaches `main` without a person looking: follow a bad version of a package from its release to `main` through the cooldown, CI and the automatic merge, and see what each would stop. Could someone else's commit take the same way?
- **M14**: The settings match: the rules on `main` and on tags, the default token, who may run workflows, secret scanning, Dependabot alerts, and a way to report a flaw privately. [`github-settings.ts`](../skills/audit-security/scripts/github-settings.ts) prints them.
- **M15** (instructions in outside text): Coding agents work here with the maintainer's rights and read issues that anyone can write. See what `.agents/` and AGENTS.md tell them to do with such text, and what an agent that was fooled could reach.
