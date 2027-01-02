# Installing Meep

This guide shows how to set up your own Meep on Cloudflare (Workers, D1 and R2) and keep it running.

## Requirements

To deploy, you need:

- a Cloudflare account (the free plan is enough) with [R2 enabled](https://developers.cloudflare.com/r2/get-started/): R2 has a free tier, but enabling it may ask for a payment method
- git
- [mise](https://mise.jdx.dev), which installs the Node.js version the project uses, [activated in your shell](https://mise.jdx.dev/getting-started.html#activate-mise) so that `npm` runs on that version

On the free plan, all the Workers on an account share [100,000 requests a day](https://developers.cloudflare.com/workers/platform/limits/). A device that shows Meep sends about 700 an hour. Once the requests are used up, nothing syncs until 00:00 UTC. The devices keep unsent changes and send them after that, once Meep is open.

To use it, you need one of these browsers:

- Safari 18 or later
- Chrome 128 or later, or another browser built on Chromium 128 or later (Edge, Brave, …)
- Firefox 125 or later

Meep is mainly used and tested on Chromium browsers, on Android and desktop. Safari (including iPhone) and Firefox haven't been checked by hand.

## Deploy

You deploy from your own machine with the [`cf`](https://www.npmjs.com/package/cf) CLI, which `npm ci` installs. These commands take the latest [release](https://github.com/oborodice/meep/releases). Don't deploy `main`: it has the latest changes, which may not be ready yet.

- After `git checkout`, git says that you are in "detached HEAD" state; that is expected.
- `npx cf auth login` opens the browser: sign in there and allow access.

```sh
git clone https://github.com/oborodice/meep.git
cd meep
git checkout v0.2.0
mise install
npm ci
npx cf auth login
cp .dev.vars.example .dev.vars.production
```

Before you deploy:

1. Set `PASSPHRASE` and `API_TOKEN` in [`.dev.vars.production`](#secrets-devvarsproduction): the example holds values that everyone knows. For `PASSPHRASE`, use a long, hard-to-guess phrase: there is no second factor, so apart from a limit on wrong attempts, only the phrase keeps others out. Generate `API_TOKEN` with `openssl rand -hex 32`.
2. Decide `resourceName`, also when you keep `meep`: [nothing else on your account may use the name](#settings-appconfiglocalts), and changing it later means starting over.
3. To change `resourceName` or any other [setting](#settings-appconfiglocalts), create `app.config.local.ts`.

`npm run deploy` builds and deploys the app, uploads the two secrets and prints the app's URL (`https://meep.<your-subdomain>.workers.dev`). On the first run, it also creates the D1 database and the R2 bucket (`meep` and `meep-images` by default). It may ask three things:

- If your first deploy warns that it will override a Worker, answer No and [choose another name](#settings-appconfiglocalts).
- If it asks to register a `workers.dev` subdomain, answer Yes and choose a name, which becomes part of the address of every Worker on your account.
- When it asks to apply the migrations, which create the tables in the D1 database, answer Yes. After a No, the app has no tables and doesn't work until you run `npm run deploy` again.

```sh
npm run deploy
```

Before you open Meep on a domain of your own, turn on [Always Use HTTPS](https://developers.cloudflare.com/ssl/edge-certificates/additional-options/always-use-https/) for it in the Cloudflare dashboard. It leads every `http://` address of the domain to HTTPS. Over plain HTTP, others could read the passphrase on its way.

Once a browser has opened Meep over HTTPS, it uses only HTTPS for that domain. This lasts until a year after the last visit, and doesn't cover subdomains. Whatever you put on the domain later has to support HTTPS too.

Then open the URL that `npm run deploy` printed, or your own domain, and sign in with your passphrase.

On the free plan, lost memos can be brought back for 7 days only. To have something older to go back to, [take a copy](#keeping-a-copy-of-the-memos) from time to time.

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
- Choose a `resourceName` that nothing else on your Cloudflare account uses, and look in its dashboard before the first deploy: the deploy takes over any Worker, D1 database or R2 bucket that already has one of these names. In such a bucket, Meep then deletes the files under `images/` that no memo uses, 7 days after its daily job first finds them.
- To host more than one Meep on the same Cloudflare account, give each a different `resourceName`. They share the account's [requests of the day](#requirements).
- The other settings are read when the app is built, so [deploy again](#deploying-again) after changing them.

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

```sh
curl -H "Authorization: Bearer <API_TOKEN>" https://meep.<your-subdomain>.workers.dev/api/v1/memos
```

See the [API reference](https://oborodice.github.io/meep/) for every endpoint. It is generated from [`openapi.yml`](../openapi.yml) (OpenAPI 3.1).

## Maintenance

### Updating

To hear of new releases, [watch the repository](https://docs.github.com/en/subscriptions-and-notifications/get-started/configuring-notifications) for releases or follow their [feed](https://github.com/oborodice/meep/releases.atom).

To update to a newer [release](https://github.com/oborodice/meep/releases), first read its release notes: before 1.0, a release may need more than this command. If you changed a setting or a secret in another clone, [change it here too](#deploying-again). Then run the command in your clone, with the tag of that release in place of `<tag>`. If it asks to apply new migrations, answer Yes:

```sh
npm run update -- <tag>
```

It checks out the release, installs the Node.js version and the packages it needs, and runs its `npm run deploy`. If your clone has local changes, it stops before changing anything; the two files in [Configuration](#configuration) don't count. When a step fails, it says which release is checked out, whether anything was deployed and what to do next.

If there are new migrations, the deploy applies them first, so the new version finds its tables ready. Migrations only add to the database and never delete data, which keeps the running version working in the meantime.

Each deploy is tagged with its release. To see which one is running, find the newest `created_on` in this list, and `workers/tag` beside it. If you changed `resourceName`, write yours in place of `meep`:

```sh
npx cf workers versions list --worker meep
```

### Deploying again

Every deploy uses the settings and both secrets of your clone. If you changed one of them in another clone, such as on a second computer, first change it here too: otherwise the deploy puts the old value back.

`npm run deploy` deploys the release that your clone is at, even when another one is running. So first see which release the clone is at:

```sh
git describe --tags
```

If it is the [release that is running](#updating), run `npm run deploy`. If not, switch the clone to the running one with `npm run update -- <tag>`, which also deploys your changed settings and secrets.

### Keeping a copy of the memos

Memos that were damaged or deleted for good come back only by [setting the D1 database back](#setting-the-d1-database-back). On the free plan, that reaches back 7 days: what was damaged or deleted longer ago doesn't come back. If you want to keep more, take a copy from time to time: run these commands in your clone. In place of `<database-id>`, write the `uuid` that the first command shows for the database named `meep`, or your `resourceName`:

```sh
npx cf d1 list
npx cf d1 query <database-id> --sql "SELECT memos.*, categories.name AS category FROM memos LEFT JOIN categories ON categories.id = memos.category_id WHERE memos.deleted_at IS NULL" > ~/meep-$(date +%F).json
```

- The copy is a file in your home folder, outside the clone, so that it can't be committed. Its name has the date, such as `meep-2026-12-24.json`. If the command shows an error, the file is empty and you have no copy.
- It holds the text of every memo on the server, also of those in the trash, and the name of its category. It lacks the images, and what a device hasn't sent yet.
- The memos stand in it in plain text: whoever can open the file can read them. Memos that you delete in Meep later stay in the copies that you took before.
- This guide doesn't describe how to get memos back into Meep from a copy, and that hasn't been tried.

### Logs

To watch requests and errors as they happen, run this in your clone. If you changed `resourceName`, write yours in place of `meep`:

```sh
npx cf observability tail --worker meep
```

To look back, open the Worker in the Cloudflare dashboard. [**Observability**](https://developers.cloudflare.com/workers/observability/logs/workers-logs/#view-logs-from-the-dashboard) keeps the requests and errors of the last few days. [**Settings > Trigger Events > View events**](https://developers.cloudflare.com/workers/configuration/cron-triggers/#view-past-events) lists the last runs of the daily job, which deletes the memos whose time in the trash is over, and images once no memo has had them for 7 days. When a run failed, Observability has the reason, at the time of the run.

### Changing a secret

To change `PASSPHRASE` or `API_TOKEN`, or to replace a forgotten one, edit [`.dev.vars.production`](#secrets-devvarsproduction) in your clone and [deploy again](#deploying-again) there.

- If someone else may have known the passphrase, also [sign every device out](#locking-out-a-lost-device): changing the passphrase alone leaves them signed in.
- Whoever has the `API_TOKEN` can read your memos and move them to the trash, until you change it. Requests to `/api/v1` in the [logs](#logs) that none of your tools made are a sign that it leaked.

### Locking out a lost device

A device stays signed in until it goes unused for 90 days; changing the passphrase doesn't end it. To lock a device out, delete its row in the `devices` table. The commands run in your clone. First, find the database ID and list the devices. The ID is the `uuid` that the first command shows for the database named `meep`, or your `resourceName`; write it in place of `<database-id>` in the others:

```sh
npx cf d1 list
npx cf d1 query <database-id> --sql "SELECT id, user_agent, datetime(created_at / 1000, 'unixepoch') AS signed_in, datetime(last_used_at / 1000, 'unixepoch') AS last_used FROM devices ORDER BY last_used_at DESC"
```

`user_agent` shows the OS, but Chromium browsers such as Brave all report themselves as Chrome. Tell those apart by when they signed in (in UTC); `last_used` is updated at most once a day.

Locking out one device, or all of them, loses no memos on the server. A device that is locked out keeps its unsent changes and sends them after you sign in there again. One case is different: if signing out was begun on it, and it never learned whether that went through, it deletes everything it holds, unsent changes too.

Then delete the lost device's row, with its `id` from the list in place of `<device-id>`:

```sh
npx cf d1 query <database-id> --sql "DELETE FROM devices WHERE id = '<device-id>'"
```

To see that it worked, list the devices again: the row has to be gone. With a wrong device ID, nothing is deleted, and no error says so.

If you can't tell which device it is, `DELETE FROM devices` signs every device out.

Locking out stops a device from syncing. Once it is online, it shows the sign-in screen; until then, it still shows the memos. Apart from the case above, locking out doesn't erase the memos already stored in that browser. Only signing out on the device itself does.

### Setting the D1 database back

If a query of yours or a faulty release damaged the memos, or many were deleted for good, [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) can set the whole database back to an earlier time, up to 7 days ago on the free plan. What was damaged or deleted longer ago doesn't come back; only a [copy that you kept](#keeping-a-copy-of-the-memos) still has the text. For memos that are still in the trash, restore them there instead.

The devices don't notice that the database went back. What reached the server after that time is then missing there and stays only on the devices that have it. A device that had synced further also misses new changes, even though it says 「同期しました。」. So follow all of these steps, within 7 days: after that, the images of memos missing on the server are deleted.

Before you set it back:

1. On every device you can reach, open Meep and press 「同期」. Do this last on the device that you will send the memos from again.
2. Leave Meep open on that device and close it on the others. Write nothing until the database is back.

Then, in your clone, list the latest changes, set the database back, and see which number it is at now:

- In place of `<database-id>`, write the `uuid` that the first command shows for the database named `meep`, or your `resourceName`.
- In place of `<time>`, write a time in UTC just before the damage, such as `2026-12-24T09:00:00Z`. Memos that were written after that time and then damaged don't show properly in the list.
- Keep the bookmark that `get-bookmark` prints: it names the state before you go back.
- `restore` warns that later data will be lost; answer Yes.

```sh
npx cf d1 list
npx cf d1 query <database-id> --sql "SELECT seq, 'memo' AS kind, substr(body, 1, 40) AS text, iif(json_valid(images), json_array_length(images), '?') AS images FROM memos WHERE deleted_at IS NULL AND trashed_at IS NULL UNION ALL SELECT seq, 'category', name, 0 FROM categories WHERE deleted_at IS NULL ORDER BY seq DESC LIMIT 200"
npx cf d1 time-travel get-bookmark <database-id>
npx cf d1 time-travel restore <database-id> --timestamp <time>
npx cf d1 query <database-id> --sql "SELECT value FROM counters"
```

The memos and categories in the list whose `seq` is higher than that `value` have to be sent again. If all 200 are higher, the list was too short: go back to the bookmark with `restore --bookmark`, and list more.

Everything else since that time is undone. Memos deleted or moved to the trash or another category are back where they were, and those taken out of the trash are in it again. Images that you removed may be back.

If you have already set the database back without the first steps, compare each device with a private window before you sign out on it. For what is missing or older on the server, do steps 3 to 6 below on that device.

Once the database is back:

1. If you updated Meep since that time, [deploy again](#deploying-again), which updates the tables again. If a release did the damage, read the notes of one without the fault instead. If they say that it resets the data on the devices, copy the memos to send again out of the device that you left open. Then [update](#updating) to that release.
2. [Lock out](#locking-out-a-lost-device) again any device that you locked out since that time: it is signed in again.
3. If the device that you left open asks you to sign in or to update (「更新する」), do so, but don't sign out. Then take it offline, so that it receives nothing until you are done.
4. On another device, sign in to Meep in a private window, which shows what the server has. If memos that you want to keep are back in its trash, take them out before 19:00 UTC: the daily job then deletes again those that went in more than 30 days ago. With only one device, do this once you are online again in step 6.
5. On the device that you left open, take the memos out of the trash that you wrote or edited since that time and want to keep, and send them again like those in the list.
   - Leave out memos and categories that are damaged on that device: sending them would put the damage back.
   - To send a memo again, add a space at its end. If it has images, also add any image and remove it again. A memo with 10 images takes no more: there, also download one, remove it and add it again.
   - To send a category again, change its name, then change it back.
6. Go online and press 「同期」. Then check in the private window that nothing is missing or older there than on the open device.
7. On every device, sign out from the menu and sign in again, on the one that you left open last. If a device asks you to sign in first, do both after that. Do this also on a device that you open only later.

### Recreating the D1 database

If you deleted the D1 database by mistake, don't run `npm run deploy`, which would create an empty one. Within 7 days, `npx cf d1 undelete <database-id>`, run in your clone, brings it back with its memos; answer Yes when it asks.

If you ever delete the D1 database and create it again, its memos are gone and every device is signed out. Apart from a [copy that you kept](#keeping-a-copy-of-the-memos), the devices' copies are all that is left, and signing out deletes them. The images are still in the R2 bucket, but the daily job deletes them after 7 days if no memo on the server has them. So follow these steps within 7 days:

1. Sign in on every device before you send anything. This sends the changes that a device hadn't sent yet.
2. Send every memo and category that you want to keep, each from the device that has its newest version. To send a memo, add a space at its end: its images go with it. To send one that is in the trash, take it out. To send a category, change its name, then change it back.
3. Sign in to Meep in a private window, which shows what the server has, and check that nothing is missing or older there than on your devices. If a memo lacks images there that a device still has, add any image to it on that device and remove it again, which sends them. If it has 10 images, do as in step 5 [above](#setting-the-d1-database-back).
4. On every device, sign out from the menu and sign in again. The app says that the memos stay on the server when you sign out; here only those that you sent do.

Signing out clears the device's copy of the memos, along with how far it has synced. Without that, the device keeps asking only for changes newer than what it already has, so it stops receiving changes without noticing.
