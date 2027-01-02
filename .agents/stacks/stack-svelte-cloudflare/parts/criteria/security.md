# Security: with the tools in round brackets

## Signing in

- **4.1.3, 15.3.4** (Cloudflare): The address comes from `CF-Connecting-IP`, which Cloudflare sets. `X-Forwarded-For` can begin with what the client sent, since Cloudflare only adds to it.

## Overuse

- **2.4.1, 15.2.2** (Cloudflare): The limits are those on D1 rows, R2 operations and storage, and CPU time.

## Injection

- **1.2.4** (SQL, Drizzle): This holds for every `sql` template and every JSON path built from a string: inside `sql`, values go through `${}`, column and table names come from the schema objects, and outside input never reaches `sql.raw`.
- **1.1.2, 1.2.1, 1.2.3, 3.2.2** (browsers, Svelte): None of these goes through `{@html}` or `innerHTML`.
- **1.5.2, 15.3.6** (JavaScript): The keys of outside JSON never become the keys of a plain object that is looked up or merged.

## Response headers

- **3.4.4, 3.4.5, 3.4.6** (Workers): `public/_headers` covers the files, and the Worker's entry the API.

## Errors and logs

- **16.3.1, 16.3.2, 16.3.3, 16.3.4, 16.2.1** (Cloudflare): The logs are what the Worker logs and what Cloudflare adds.

## Packages and the build

- **15.1.2** (npm): `package-lock.json` pins every package to the npm registry with a hash. What ships is under `dependencies`.
- **M7** (npm): What `architecture` A77 asks, npm does by `min-release-age` (how long: A72 there), and by `allow-git` and `allow-remote`, set to `none`. `min-release-age-exclude` names only packages whose security fix is still too new.
- **M16** (Cloudflare, what a deploy sends): The settings, bindings and secrets that arrive at Cloudflare open nothing beyond the app. That goes for every address under which the app answers, a secret sent as plain text, a binding that no code uses, and what Cloudflare chooses by itself for what isn't sent. What was once set and is gone from `cloudflare.config.ts` doesn't stay behind.
