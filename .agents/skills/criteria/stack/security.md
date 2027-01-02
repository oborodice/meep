# Security: with the tools in round brackets

## Signing in

- **4.1.3, 15.3.4** (Cloudflare): The address comes from `CF-Connecting-IP`, which Cloudflare sets. `X-Forwarded-For` can begin with what the client sent, since Cloudflare only adds to it.

## Staying signed in

- **3.3.1, 3.3.2, 3.3.3, 3.3.4** (browsers): The cookie is `Secure`, `HttpOnly` and `SameSite`, never appears in a response body, and has the `__Host-` prefix. The same settings hold where it is renewed and removed.

## What a request may do

- **3.5.1, 3.5.2, 3.5.3** (browsers): Another website can't make the owner's browser change something: signing in and out included, with a form, a `text/plain` body or a link. No `GET` changes data that matters.
- **3.4.2** (browsers): No response lets another origin read it.

## Overuse

- **2.4.1, 15.2.2** (Cloudflare): The limits are those on D1 rows, R2 operations and storage, and CPU time.

## Injection

- **1.2.4** (SQL, Drizzle): This holds for every `sql` template and every JSON path built from a string: inside `sql`, values go through `${}`, column and table names come from the schema objects, and outside input never reaches `sql.raw`.
- **1.1.2, 1.2.1, 1.2.3, 3.2.2** (browsers, Svelte): None of these goes through `{@html}` or `innerHTML`.
- **1.5.2, 15.3.6** (JavaScript): The keys of outside JSON never become the keys of a plain object that is looked up or merged.

## Images

- **3.2.1** (browsers): An image or an API answer opened directly in the browser can't run as a page.

## Response headers

`public/_headers` covers the files, the Worker's entry the API; errors too.

- **3.4.1, 4.1.2, 12.2.1** (browsers): The app stays on HTTPS: a `Strict-Transport-Security` header of a year or more, and no answer to a token sent over plain HTTP.
- **3.4.3** (browsers): The Content Security Policy lets through only what the app uses.
- **3.4.4, 3.4.5, 3.4.6** (browsers): Every response, also a 404 and an API answer, has `nosniff`, a referrer policy and `frame-ancestors`.
- **4.1.1** (browsers): The content type matches what is sent, with a charset for text.

## What stays on a device

- **14.3.1** (browsers): Look at IndexedDB, caches and `localStorage`.
- **14.3.2, 14.2.2** (browsers): Every response with the owner's data tells browsers and caches not to keep it. After signing out, the browser's HTTP cache holds none of them.
- **3.5.5** (browsers): What arrives through `postMessage` or a `BroadcastChannel` is checked, and the worst it can do is harmless.
- **M3** (PWA, Service Worker): Its caches hold only the app's own files from the build: no answer from any API, and no page or script that something else put there.
- **M4** (Service Worker): Look also at the Service Worker, woken by Background Sync or by a tab that closes.

## Errors and logs

- **16.3.1, 16.3.2, 16.3.3, 16.3.4, 16.2.1** (Cloudflare): The logs are what the Worker logs and what Cloudflare adds.

## Packages and the build

- **15.1.2** (npm): `package-lock.json` pins every package to the npm registry with a hash. What ships is under `dependencies`.
- **M7** (npm): What `architecture` A77 asks, npm does by `min-release-age` (how long: A72 there), and by `allow-git` and `allow-remote`, set to `none`. `min-release-age-exclude` names only packages whose security fix is still too new.
- **M16** (Cloudflare, what a deploy sends): The settings, bindings and secrets that arrive at Cloudflare open nothing beyond the app. That goes for every address under which the app answers, a secret sent as plain text, a binding that no code uses, and what Cloudflare chooses by itself for what isn't sent. What was once set and is gone from `cloudflare.config.ts` doesn't stay behind.

## GitHub

`.github/`, and the repository's settings. From GitHub's [secure use reference](https://docs.github.com/en/actions/reference/security/secure-use).

- **M9** (GitHub Actions): No workflow runs code or uses files from a stranger's pull request with a token that can write or with a secret: look for `pull_request_target`, `workflow_run`, `issue_comment`, shared caches and artifacts.
- **M10** (GitHub Actions): Each job's token has only what it needs, and doesn't stay where a later step can read it: `actions/checkout` uses `persist-credentials: false`.
- **M11** (GitHub Actions): No `${{ }}` with a value that a stranger can set (a title, a branch name, a body) is inside a `run:` or a script.
- **M12** (GitHub Actions): Each Action is pinned to a commit SHA, and so is each Action that it uses in turn; GitHub's lockfile for workflows does both. That commit belongs to its own repository, is the version that the comment says, is still maintained and has no published flaw: Dependabot gives no alert for an Action pinned to a SHA. The tools that workflows download are pinned too. A new Action is added at the newest release that has been out as long as a new package has to be (`architecture` A72).
- **M13** (GitHub, Dependabot): What reaches `main` without a person looking: follow a bad version of a package from its release to `main` through the cooldown, CI and any automatic merge, and see what each would stop. Could someone else's commit take the same way?
- **M14** (GitHub): The settings match: the rules on `main` and on tags, the default token, who may run workflows, secret scanning, Dependabot alerts, and a way to report a flaw privately.
