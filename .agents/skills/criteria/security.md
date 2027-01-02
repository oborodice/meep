# Security

The numbers are requirements of [OWASP ASVS 5.0.0](https://github.com/OWASP/ASVS/tree/v5.0.0_release/5.0/en), levels 1 and 2. Those that begin with `M` are these criteria's own, for what ASVS doesn't ask at these levels; each says in brackets, or above its group, where it comes from or what it is about. Where the text says who is allowed or what is right, it is the reference's view: a project may differ on purpose, and that difference is what to report.

## Signing in

- **6.1.1, 6.3.1**: Guessing the password is slowed enough for one that a person would choose. Work out how many tries a day get through, from one address and from many. Then the other side: what a stranger can do with wrong tries to keep the owner out, and for how long.
- **2.3.4**: Tries sent at the same moment can't get past the count.
- **4.1.3, 15.3.4**: The address that is counted comes from something that the client can't set. Try IPv6 forms, a missing header and one sent by the client.
- **6.2.1, 6.2.4, 6.2.12**: A password that is short, common, leaked or expected, such as the app's name, is refused, or whoever sets it is at least warned there. Short is under 15 characters where the password is the only factor, and under 8 otherwise. Nobody has to mix kinds of characters ([NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html), section 3.1.1.2, for both). The same holds for the API's token, and guesses at it are slowed as 6.1.1, 6.3.1 ask for the password.
- **6.3.2, 13.2.3**: Nothing deploys with the example value of a secret, or with an empty secret that lets everyone in.
- **6.2.5, 6.2.8, 6.2.9**: Any characters and at least 64 of them work, and the password is compared exactly as typed: nothing trims, cuts or changes it on the way, from where it is set to the comparison. This holds for every ASCII punctuation mark, alone, in pairs and before letters.
- **6.2.6, 6.2.7**: The field hides what is typed, and pasting and password managers work.
- **6.2.2, 6.4.3**: The documentation says how to change each secret, or replace a forgotten one, and what that does to signed-in devices.
- **6.3.3**: Signing in takes two factors, or there is a written reason for one, with what makes up for it.
- **6.1.3, 6.3.4**: Every way in is documented, and none opens what belongs to another. Look for one more: a route, a debug page, a preview.
- **M1** (API Security Top 10, API2 and API5): What someone with the API's token can do is as little as the outside tools need, and whoever runs the app can tell that it leaked and replace it.

## Staying signed in

The token is the one that a device gets by signing in.

- **7.2.1, 7.2.2, 7.2.3, 11.5.1, 11.2.3**: The token is made on the server for each sign-in, from a secure random source with at least 128 bits, and checked there on every request. No other value that must not be guessed comes from a UUID, a time or `Math.random`.
- **7.2.4**: Signing in gives a new token and ends the one the device had.
- **7.1.1, 7.3.1, 7.3.2**: A token ends after a time without use, and also at some age however much it is used. The documentation tells both, or why one is missing.
- **7.1.2**: How many devices can be signed in is a decision that is written down.
- **7.4.1**: After signing out or expiring, the token is refused everywhere, also when the request races with the sign-out or comes from the Service Worker.
- **7.4.3, 7.4.5, 7.5.2**: The owner can see what is signed in, well enough to recognize a device, and end one device or all of them, also after changing the password.
- **7.4.4**: Signing out is easy to find wherever the app is signed in.
- **3.3.1, 3.3.2, 3.3.3, 3.3.4** (browsers): The cookie is `Secure`, `HttpOnly` and `SameSite`, never appears in a response body, and has the `__Host-` prefix. The same settings hold where it is renewed and removed.

## What a request may do

- **8.2.1, 8.3.1**: Every route that isn't open on purpose needs a token, enforced on the server. Read the order in which the middleware and routes are registered, and try an odd path or method: a trailing slash, doubled slashes, capitals, `HEAD`, `OPTIONS`.
- **8.2.2, 8.2.3, 15.3.1**: Each response holds only what its caller needs: no internal columns, no contents behind a deletion mark.
- **15.3.3, 2.2.3**: A request changes only the fields meant to be changed, and combinations are checked: a group that is gone, an ID that exists already, the same image in two entries.
- **2.2.1, 2.2.2, 1.4.2, 15.3.5**: Every parameter, query, header and body is checked on the server for type, length and range, whatever the app checked before. Try the largest integer, a date far in the future, an empty body, lone surrogates and a NUL.
- **2.3.2**: The limits the app shows (length, images per entry, image size) are enforced by the server, also for a request that the app didn't make.
- **15.3.7**: A parameter or header that comes twice is read one way only, by the check and by the code after it.
- **2.3.3**: What belongs together is written together: a failure halfway leaves no half-signed-in device, no count without its try.
- **16.5.2, 16.5.3**: When the database or the file storage fails or a secret is missing, the answer is a refusal, never access.
- **13.4.5**: What answers without signing in, such as a health check or a published API reference, is there on purpose and says nothing of use to a stranger.
- **14.2.1**: No secret and no text of an entry is in a URL.
- **3.5.1, 3.5.2, 3.5.3** (browsers): Another website can't make the owner's browser change something: signing in and out included, with a form, a `text/plain` body or a link. No `GET` changes data that matters.
- **3.4.2** (browsers): No response lets another origin read it.

## Overuse

- **2.4.1, 15.2.2**: With cheap requests, neither a stranger nor someone with a leaked token can use up the limits of the plan that the app runs on. Before the caller is known, nothing is done that isn't needed to know them, and what such requests leave behind gets deleted.
- **5.2.1**: An upload is refused by size before it is all in memory, also when it lies about its length or gives none.

## Injection

- **1.2.4**: Values reach a database query only as parameters.
- **1.1.1, 1.2.2**: IDs put in a path are encoded, and decoded once. A link in an entry opens only as `http` or `https`, and shows where it goes: look at a name before `@`, and letters that look alike.
- **1.1.2, 1.2.1, 1.2.3, 3.2.2**: The text of entries, the names of groups and file names reach the page as text: no markup, attribute or style is built from them. The same for the values the build writes into `index.html`, the manifest and the scripts.
- **1.3.2**: Nothing runs a string as code.
- **1.5.2, 15.3.6**: Outside JSON is checked against a shape before use.
- **1.2.5**: Scripts pass outside values (a tag, a branch name, what `gh` returns) to commands as separate arguments, never through a shell, and not where a leading `-` would make an option of them.
- **1.3.6, 13.2.4, 13.2.5**: The server sends no request to an address that a request can choose, and the page loads from outside only what the project has decided on.

## Images

- **5.2.2, 1.3.4**: Only the types of image that the app needs are stored, judged by the contents and not by what the sender says; SVG and HTML are refused. Try a file that starts like an allowed type and goes on as something else, and open it as a page of its own.
- **5.3.2**: Where an image is stored comes from checked values only, and nobody can replace an image that exists.
- **5.4.1**: No file name from outside is kept or used for a download.
- **M2** (ASVS 14.2.8, level 3; location in photos): No path sends or stores a photo with its location: try a small image, a pasted and a dropped one.
- **3.2.1** (browsers): An image or an API answer opened directly in the browser can't run as a page.

## Response headers

Those of the files and those of the API's answers, errors too.

- **3.4.1, 4.1.2, 12.2.1** (HTTP): The app stays on HTTPS: a `Strict-Transport-Security` header of a year or more, and no answer to a token sent over plain HTTP.
- **3.4.3** (browsers): The Content Security Policy lets through only what the app uses.
- **3.4.4, 3.4.5, 3.4.6** (browsers): Every response, also a 404 and an API answer, has `nosniff`, a referrer policy and `frame-ancestors`.
- **4.1.1** (HTTP): The content type matches what is sent, with a charset for text.

## What stays on a device

- **14.3.1**: Signing out leaves nothing of the entries on the device, also in other tabs and in what a tab still holds in memory. Go through each way it can stop halfway (offline, a blocked delete, unsent changes) and what the owner is told.
  - (browsers): Look at IndexedDB, caches and `localStorage`.
- **14.3.3**: Nothing sensitive is on the device beyond what the app needs there: no password, no token that a script can read.
- **M4** (PWA, several tabs): After one tab signs out, no other tab, waiting request or background task writes the entries back or sends what was queued.
  - (Service Worker): Look also at the Service Worker, woken by Background Sync or by a tab that closes.
- **M5** (PWA, a lost device): What someone holding the device sees after the token was removed or ran out, online and offline, is what the documentation says.
- **M6** (PWA, updates): A release with a security fix reaches devices that have the app installed: how long can an old version go on, and does the owner learn that there is a new one?
- **14.3.2, 14.2.2** (browsers): Every response with the owner's data tells browsers and caches not to keep it. After signing out, the browser's HTTP cache holds none of them.
- **3.5.5** (browsers): What arrives through `postMessage` or a `BroadcastChannel` is checked, and the worst it can do is harmless.
- **M3** (PWA, Service Worker): Its caches hold only the app's own files from the build: no answer from any API, and no page or script that something else put there.

## Secrets and hashing

- **13.3.1, 13.3.2**: The secrets are only where they are needed: not in the repository or its history, the built files, the logs, a command's arguments or CI.
- **11.2.1, 11.4.1, 11.4.3**: Hashing, random values and comparing secrets use the platform's functions, with SHA-256 or stronger, and take the same time whatever is sent.
- **11.4.2**: How the password is kept. The reference asks for a slow password hash. Say who can read it and what it would take to turn it into a sign-in.

## Errors and logs

- **16.5.1**: An error answer says nothing about the inside: no query, stack or name of a binding.
- **16.2.5**: The logs hold no token and nothing else that the project keeps out of them, whatever goes wrong. Make things fail and read everything that is logged.
- **1.3.10, 16.4.1**: What a stranger sends can't forge a log line or act as a format string.
- **16.3.1, 16.3.2, 16.3.3, 16.3.4, 16.2.1**: From the logs, whoever runs the app could see that someone is guessing the password or the token, that a new device signed in, and that something broke.

## What leaves the app, and what is deleted

- **14.2.3**: Entries, images and the app's address go to nobody else: links, sharing, fonts, a published API reference.
- **14.2.4**: What the owner deletes is gone when the app says so: the entry in the database, its images in the file storage and on every device. Follow one entry through the trash and one image that was taken off.

## Packages and the build

- **15.1.1, 15.2.1**: No package has a known flaw that the app can reach. A security fix doesn't wait as other updates may, and what is left waiting still has a reason.
- **13.4.1, 13.4.2, 15.2.3**: Only the built app is deployed: no source maps among the files that are served (`assets/`), no tests, no development code and nothing from the working folder.
- **M7** (Top 10:2025, A03): What runs during the install and the deploy on the machine of whoever deploys the app, next to their login at the host and the secrets: install scripts, downloads without a hash, configuration that is run as code. A new package's name comes from its own documentation or repository, not from memory: strangers register names that look like a known one, or that agents make up.
- **M8** (Top 10:2025, A08): What someone checks out to deploy is what was released: who can move a tag, and would the update notice?

## GitHub

`.github/`, and the repository's settings. From GitHub's [secure use reference](https://docs.github.com/en/actions/reference/security/secure-use).

- **M15** (instructions in outside text): Coding agents work here with the maintainer's rights and read issues that anyone can write. See what `.agents/` and AGENTS.md tell them to do with such text, and what an agent that was fooled could reach.
- **M9** (GitHub Actions): No workflow runs code or uses files from a stranger's pull request with a token that can write or with a secret: look for `pull_request_target`, `workflow_run`, `issue_comment`, shared caches and artifacts.
- **M10** (GitHub Actions): Each job's token has only what it needs, and doesn't stay where a later step can read it: `actions/checkout` uses `persist-credentials: false`.
- **M11** (GitHub Actions): No `${{ }}` with a value that a stranger can set (a title, a branch name, a body) is inside a `run:` or a script.
- **M12** (GitHub Actions): Each Action is pinned to a commit SHA, and so is each Action that it uses in turn; GitHub's lockfile for workflows does both. That commit belongs to its own repository, is the version that the comment says, is still maintained and has no published flaw: Dependabot gives no alert for an Action pinned to a SHA. The tools that workflows download are pinned too. A new Action is added at the newest release that has been out as long as a new package has to be (`architecture` A72).
- **M13** (GitHub): What reaches `main` without a person looking: follow a bad version of a package from its release to `main` through the cooldown, CI and any automatic merge, and see what each would stop. Could someone else's commit take the same way?
- **M14** (GitHub): The settings match: the rules on `main` and on tags, the default token, who may run workflows, secret scanning, Dependabot alerts, and a way to report a flaw privately.
