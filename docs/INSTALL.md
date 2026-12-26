# Installing Meep

This guide shows how to set up your own Meep on Cloudflare (Workers, D1 and R2) and keep it running.

## Requirements

To deploy, you need:

- a Cloudflare account (the free plan is enough) with [R2 enabled](https://developers.cloudflare.com/r2/get-started/): R2 has a free tier, but enabling it may ask for a payment method
- git
- [mise](https://mise.jdx.dev), which installs the Node.js version the project uses, [activated in your shell](https://mise.jdx.dev/getting-started.html#activate-mise) so that `npm` runs on that version

On the free plan, all the Workers on an account share [100,000 requests a day](https://developers.cloudflare.com/workers/platform/limits/). A device that shows Meep sends about 1,400 an hour. Once the requests are used up, nothing syncs until 00:00 UTC. The devices keep unsent changes and send them after that, once Meep is open.

To use it, you need one of these browsers:

- Safari 17 or later
- Chrome 120 or later, or another browser built on Chromium 120 or later (Edge, Brave, …)
- Firefox 125 or later

Meep is mainly used and tested on Chromium browsers, on Android and desktop. Safari (including iPhone) and Firefox haven't been checked by hand.

## Deploy

You deploy from your own machine with the [`cf`](https://www.npmjs.com/package/cf) CLI, which `npm ci` installs.

```console
$ git clone https://github.com/oborodice/meep.git
$ cd meep
$ git checkout v0.2.0                              # the latest release
$ mise install
$ npm ci
$ npx cf auth login                                # opens the browser; sign in and allow access
$ cp .dev.vars.example .dev.vars.production        # then set PASSPHRASE and API_TOKEN in it
$ npm run deploy
```

- Deploy a [release](https://github.com/oborodice/meep/releases), not `main`. `main` has the latest changes, which may not be ready yet. Git says you are in "detached HEAD" state after checking out a release; that is expected.
- For `PASSPHRASE`, use a long, hard-to-guess phrase: there is no second factor, so apart from a limit on wrong attempts, only the phrase keeps others out. Generate `API_TOKEN` with `openssl rand -hex 32`.
- To change any [settings](#settings-appconfiglocalts), create `app.config.local.ts` before `npm run deploy`. Decide `resourceName` now, also when you keep `meep`: [nothing else on your account may use the name](#settings-appconfiglocalts), and it can't be changed later without starting over.
- `npm run deploy` builds and deploys the app, uploads the two secrets and prints the app's URL (`https://meep.<your-subdomain>.workers.dev`). On the first run, it also creates the D1 database and the R2 bucket (`meep` and `meep-images` by default).
- It also applies the migrations, which create the tables in the D1 database. Answer Yes when it asks to apply them. After a No, the app has no tables and doesn't work until you run `npm run deploy` again. If your first deploy warns instead that it will override a Worker, answer No and [choose another name](#settings-appconfiglocalts).

Open the URL that `npm run deploy` printed and sign in with your passphrase.

Before you sign in on a domain of your own, turn on [Always Use HTTPS](https://developers.cloudflare.com/ssl/edge-certificates/additional-options/always-use-https/) for it in the Cloudflare dashboard. It leads every `http://` address of the domain to HTTPS. Over plain HTTP, others could read the passphrase on its way.

## Configuration

Your own settings go in two files. Both are ignored by git, so [updating](#updating) never conflicts with them.

### Settings (`app.config.local.ts`)

Create `app.config.local.ts` next to [`app.config.ts`](../app.config.ts). It overrides the defaults there, so set only the settings you want to change. An unknown setting or a file that can't be read stops the deploy. Check the file's name yourself: under most other names, it is ignored and the defaults are used.

| Setting        | Default                          | Used for                                                                              |
| :------------- | :------------------------------- | :------------------------------------------------------------------------------------ |
| `name`         | `Meep`                           | the tab title, the home-screen name, the sign-in screen and the app's notices         |
| `description`  | `A simple, card-style notes app` | the manifest's description, which some browsers show when installing the app          |
| `resourceName` | `meep`                           | the names of the Worker and the D1 database; the R2 bucket is `<resourceName>-images` |

For example, to rename the app:

```ts
import type { AppConfig } from "./app.config.ts";
export default { name: "My Notes" } satisfies Partial<AppConfig>;
```

- Set `resourceName` before the first deploy. Changing it later creates a new Worker, D1 database and R2 bucket; existing data is not moved.
- Choose a `resourceName` that nothing else on your Cloudflare account uses, and look in its dashboard before the first deploy: the deploy takes over any Worker, D1 database or R2 bucket that already has one of these names. In such a bucket, Meep then deletes the files under `images/` that no memo uses, once they are 7 days old.
- To host more than one Meep on the same Cloudflare account, give each a different `resourceName`. They share the account's [requests of the day](#requirements).
- The other settings are read when the app is built, so run `npm run deploy` again after changing them.

### Secrets (`.dev.vars.production`)

Create `.dev.vars.production` by copying [`.dev.vars.example`](../.dev.vars.example). It holds the two secrets, which `npm run deploy` uploads:

| Secret       | Used for                          |
| :----------- | :-------------------------------- |
| `PASSPHRASE` | signing in                        |
| `API_TOKEN`  | the [external API](#external-api) |

- Both are required, even if you don't use the API; without them, the deploy stops.
- What you write between the quotes is uploaded as it is, `$` and `#` included. The deploy stops at a value with `\$`, and when it isn't clear where a value ends.
- Use only letters and digits in `API_TOKEN`.

## External API

Other tools can list memos and move them to the trash through `/api/v1` on your app's URL. Send [`API_TOKEN`](#secrets-devvarsproduction) in the `Authorization` header with every request:

```console
$ curl -H "Authorization: Bearer <API_TOKEN>" https://meep.<your-subdomain>.workers.dev/api/v1/memos
```

See the [API reference](https://oborodice.github.io/meep/) for every endpoint. It is generated from [`openapi.yml`](../openapi.yml) (OpenAPI 3.1).

## Maintenance

### Updating

To hear of new releases, [watch the repository](https://docs.github.com/en/subscriptions-and-notifications/get-started/configuring-notifications) for releases or follow their [feed](https://github.com/oborodice/meep/releases.atom).

To update to a newer [release](https://github.com/oborodice/meep/releases), first read its release notes: before 1.0, a release may need more than this command. Then run it in your clone:

```console
$ npm run update -- <tag>                          # the tag of the release to update to
```

It checks out the release, installs the Node.js version and the packages it needs, and runs its `npm run deploy`. If your clone has local changes, it stops before changing anything; the two files in [Configuration](#configuration) don't count. When a step fails, it says which release is checked out, whether anything was deployed and what to do next.

If there are new migrations, the deploy applies them first (answer Yes when it asks), so the new version finds its tables ready. Migrations only add to the database and never delete data, which keeps the running version working in the meantime.

Each deploy is tagged with its release. To see which one is running, find the newest `created_on` in this list, and `workers/tag` beside it:

```console
$ npx cf workers versions list --worker meep       # use your resourceName if you changed it
```

### Logs

To watch requests and errors as they happen:

```console
$ npx cf observability tail --worker meep          # use your resourceName if you changed it
```

To look back, open the Worker in the Cloudflare dashboard. [**Observability**](https://developers.cloudflare.com/workers/observability/logs/workers-logs/#view-logs-from-the-dashboard) keeps the requests and errors of the last few days. [**Settings > Trigger Events > View events**](https://developers.cloudflare.com/workers/configuration/cron-triggers/#view-past-events) lists the last runs of the daily job, which deletes the memos whose time in the trash is over, and images once no memo has had them for 7 days.

### Changing a secret

To change `PASSPHRASE` or `API_TOKEN`, or to replace a forgotten one, edit [`.dev.vars.production`](#secrets-devvarsproduction) and run `npm run deploy` again.

- If someone else may have known the passphrase, also [sign every device out](#locking-out-a-lost-device): changing the passphrase alone leaves them signed in.
- Whoever has the `API_TOKEN` can read your memos and move them to the trash, until you change it. Requests to `/api/v1` in the [logs](#logs) that none of your tools made are a sign that it leaked.

### Locking out a lost device

A device stays signed in until it goes unused for 90 days; changing the passphrase doesn't end it. To lock a device out, delete its row in the `devices` table. First, find the database ID and list the devices:

```console
$ npx cf d1 list                                   # the "uuid" of the database named meep (or your resourceName)
$ npx cf d1 query <database-id> --sql "SELECT id, user_agent, datetime(created_at / 1000, 'unixepoch') AS signed_in, datetime(last_used_at / 1000, 'unixepoch') AS last_used FROM devices ORDER BY last_used_at DESC"
```

`user_agent` shows the OS, but Chromium browsers such as Brave all report themselves as Chrome. Tell those apart by when they signed in (in UTC); `last_used` is updated at most once a day.

Then delete the lost device's row:

```console
$ npx cf d1 query <database-id> --sql "DELETE FROM devices WHERE id = '<device-id>'"
```

If you can't tell which device it is, `DELETE FROM devices` signs every device out. No memos are lost: each device keeps its unsent changes and sends them after you sign in again.

Locking out stops a device from syncing. Once it is online, it shows the sign-in screen; until then, it still shows the memos. Locking out doesn't erase the memos already stored in that browser. Only signing out on the device itself does.

### Recreating the D1 database

If you ever delete the D1 database and create it again, its memos are gone and every device is signed out. Sign in on each device and copy out the memos you want to keep: the devices' copies are all that is left, and signing out deletes them. Then sign out from the menu and sign in once more.

- When you sign out, the app says that the memos stay on the server; here they don't.
- Signing out clears the device's copy of the memos, along with how far it has synced. Without that, the device keeps asking only for changes newer than what it already has, so it stops receiving changes without noticing.
