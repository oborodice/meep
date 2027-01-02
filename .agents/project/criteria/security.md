# Security: Meep

The password is the passphrase, and the API's token is `API_TOKEN`; these two are the secrets. Whoever runs or deploys the app is a self-hoster, and the documentation for them is [INSTALL.md](../../../docs/INSTALL.md). They update with `npm run update`. The entries are memos, and their groups categories. The server is the Worker, with its entry in `worker/index.ts`, its database D1 and its file storage R2.

## Signing in

`worker/app/auth.ts`, `worker/app/sign-in-throttle.ts`, `worker/app/source-key.ts`, `src/lib/auth/`, and what INSTALL.md says about the two secrets.

- **6.3.2, 13.2.3** (Meep): The example values are those of `.dev.vars.example`.
- **6.2.5, 6.2.8, 6.2.9** (Meep): The passphrase is set in `.dev.vars.production`. Values that stop the deploy with a message, such as one with `\$`, are refused on purpose.
- **6.3.3** (Meep): One factor is all it takes, as [INSTALL.md](../../../docs/INSTALL.md#deploy) says.
- **6.1.3, 6.3.4** (Meep): The [two secrets](../../../docs/INSTALL.md#secrets-devvarsproduction) are the only ways in.

## Staying signed in

`worker/app/auth.ts`, the `devices` table, `src/lib/auth/`.

- **7.4.3, 7.4.5, 7.5.2** (Meep): [INSTALL.md's steps](../../../docs/INSTALL.md#locking-out-a-lost-device) fit the schema: the queries work, and are enough to recognize a device.
- **3.3.1, 3.3.2, 3.3.3, 3.3.4** (Meep): The cookie's [name can't change](../../../AGENTS.md#hard-rules) without signing everyone out.

## What a request may do

All of `worker/`, and the limits in `shared/` that it checks by.

- **8.2.1, 8.3.1** (Meep): Only signing in, signing out and the health check are open. Every other route needs the device token or `API_TOKEN`.
- **8.2.2, 8.2.3, 15.3.1** (Meep): `/api/v1` gives nothing that is in the trash or deleted.
- **15.3.3, 2.2.3** (Meep): Look also at what `changed` names.

## Overuse

- **2.4.1, 15.2.2** (Meep): The plan is the [free one](../../../docs/ARCHITECTURE.md#platform).

## Injection

- **1.2.5** (Meep): The scripts are those in `scripts/` and `.agents/`.
- **1.3.6, 13.2.4, 13.2.5** (Meep): The page loads nothing from outside.
- **1.2.4** (Meep): This holds for every `sql` template and every JSON path built from a string: inside `sql`, values go through `${}`, column and table names come from the schema objects, and outside input never reaches `sql.raw`.

## Images

`src/lib/images/`, `worker/app/images.ts`, `worker/image-cleanup.ts`.

- **5.2.2, 1.3.4** (Meep): Only WebP is stored.
- **M2** (Meep): No path sends or stores the original file instead of the [redrawn](../../../docs/ARCHITECTURE.md#client-data-and-sync) one. Try also a WebP, and an image that can't be redrawn.

## What stays on a device

`shared/db/`, `src/lib/auth/`, `src/lib/sync/`, `sw/`.

- **14.3.1** (Meep): What signing out deletes, and when, is as [ARCHITECTURE.md](../../../docs/ARCHITECTURE.md#client-data-and-sync) says.
- **14.3.3** (Meep): The device keeps memos and images unencrypted, which the app needs offline.

## Secrets and hashing

- **11.4.2** (Meep): The passphrase is kept as a [Worker secret](../../../docs/INSTALL.md#secrets-devvarsproduction).

## Errors and logs

- **16.2.5** (Meep): What is kept out of the logs stands in [ARCHITECTURE.md](../../../docs/ARCHITECTURE.md#server).

## Packages and the build

- **15.1.1, 15.2.1** (Meep): An update waits as `architecture` A72 says. DEPENDENCIES.md says what is [left waiting](../../../docs/DEPENDENCIES.md#updating).
- **15.1.2** (Meep): `tests/package-lock.test.ts` checks the lock file on every change: see that it still looks at every entry, and whether what it accepts is still right. Build tools that add code of their own to what ships stay in `devDependencies`, as [DEPENDENCIES.md](../../../docs/DEPENDENCIES.md#where-a-package-goes-and-its-license-notice) says.
- **M7** (Meep): The commands are `npm ci` and `npm run deploy`, and the login is the one at Cloudflare.
