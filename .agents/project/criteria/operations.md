# Operations: Meep

The owner is a self-hoster, and the documentation for them is [INSTALL.md](../../../docs/INSTALL.md). They deploy with `npm run deploy` and update with `npm run update`. Their files are `app.config.local.ts` for the settings and `.dev.vars.production` for the two secrets. The app's name on the account is the setting `resourceName`. The plan is the free one, and the large data the [large Meep](performance.md) with its three devices. The entries are memos, and their groups categories.

## Part 1: the first deploy

From [Deploy](../../../docs/INSTALL.md#deploy) and [Configuration](../../../docs/INSTALL.md#configuration) in INSTALL.md.

- **K8** (Meep): The bucket's name is `resourceName` with `-images` added, which can make it too long.
- **K11** (Meep): A file without a default export is such a mistake too.

## Part 2: updates

From [Updating](../../../docs/INSTALL.md#updating) and the [hard rules](../../../AGENTS.md#hard-rules).

- **K31** (Meep): The pairs of versions themselves belong to `audit-sync` (its V items).
- **K32** (Meep): The API is `/api/v1`.

## Part 3: the daily jobs

From the comments at `scheduled` in `worker/index.ts` and `triggers` in `cloudflare.config.ts`.

- **K47** (Meep): Look at memos in the trash, images that no memo has, sign-ins that ended, and records of failed sign-ins.

## Part 4: the plan's limits

From [Platform](../../../docs/ARCHITECTURE.md#platform).

- **K57** (Meep): It is `/api/` that then answers with Cloudflare's page or status. The app opens and works offline until the next day.
- **K63** (Meep): None of it needs a trial, or a card beyond what [Requirements](../../../docs/INSTALL.md#requirements) says of R2.

## Part 5: what the logs show

From [Logs](../../../docs/INSTALL.md#logs) in INSTALL.md, and "Error responses" in [Server](../../../docs/ARCHITECTURE.md#server).

- **K73** (Meep): Look above all at a refusal that makes the app stop syncing.

## Part 6: getting data back

From [Setting the D1 database back](../../../docs/INSTALL.md#setting-the-d1-database-back) and [Recreating the D1 database](../../../docs/INSTALL.md#recreating-the-d1-database) in INSTALL.md, and D1's [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/).

- **K92** (Meep): Compare how far a device has synced with the number the server hands out next.
- **K100** (Meep): The API is `/api/v1`.

## Part 7: releases

From [Releasing](../../../docs/MAINTAINING.md#releasing) in MAINTAINING.md, which holds the steps for a release.

- **K115** (Meep): The rule is the one in "Releasing".

## Part 8: license notices

- **K121** (Meep): The file of notices is `licenses.txt`.
