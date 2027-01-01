# Documents: Meep

## What each document states

- **W1** (Meep): The GIF in README.md shows the app as it looks and works today, and its text alternative says what happens in it.
- **W2** (Meep): INSTALL.md, Requirements and Deploy: the browsers against the build's targets and the features the code uses without a fallback; the Node.js version, the CLI, and what `npm run deploy` does, asks, prints and creates (`scripts/deploy.ts`, `cloudflare.config.ts`).
- **W3** (Meep): INSTALL.md, Configuration and External API: each setting, its default and every place it is used (`app.config.ts`, `vite/app-config.ts`, a search for its name); what happens when a secret is missing or changed; which characters each may hold, and that such a value reaches the Worker as written.
- **W4** (Meep): INSTALL.md, Maintenance: what an update does and when it stops (`scripts/update.ts`); how long a device stays signed in, and what changing a secret does (`worker/app/auth.ts`); each query against `worker/schema.ts`; what signing out, locking out, and a database set back or made anew leave on a device.
- **W5** (Meep): CONTRIBUTING.md: what each command does, what `npm ci` and the pre-commit hook do (`package.json`, `lefthook.yml`), what CI runs (`.github/workflows/`), the notes on the local D1, how the API reference is published. MAINTAINING.md: what each command does, and what it says of CI, Dependabot and the release notes (`.github/`).
- **W6** (Meep): The document on the packages is DEPENDENCIES.md. Look there also at where packages go, `.npmrc`, `allowScripts` and what Dependabot covers.
- **W7** (Meep): `openapi.yml` describes what `worker/v1/` does. The text is written in the code, not in the file.
- **W8** (Meep): Search every file in git, also those in `.agents/`, `.github/`, `migrations/`, `public/` and at the root, for comments that name a file or a tool. Include the examples in `app.config.ts` and `.dev.vars.example`, which self-hosters copy.
- **W9** (Meep): The documents on code and tests are CODE.md and TESTING.md.
- **W10** (Meep): The document on the architecture is ARCHITECTURE.md. Look there also at what the client does on each status (`shared/send.ts`), and at the channels, locks and `localStorage` keys.
- **W11** (Meep): The document on the UI is UI.md.

## Names and links

- **W13** (Meep): [Documents](../../../docs/CODE.md#documents) in CODE.md names the command that checks a part of this.

## Steps

- **W21** (Meep): Follow "Deploy" in INSTALL.md up to the deploy, and "Development" in CONTRIBUTING.md to the app in a browser.
- **W22** (Meep): Follow INSTALL.md's "Updating" through `scripts/update.ts`, and MAINTAINING.md's "Releasing".
- **W25** (Meep): The code of an example that is to be copied keeps the criteria on [refactoring](../../skills/criteria/refactoring.md).

## What is missing

- **W31** (Meep): The settings are in `app.config.ts` and `.dev.vars.example`, the scripts in `package.json` and `scripts/`.
- **W32** (Meep): The errors are those with which `deploy.ts`, `update.ts`, the build's own checks and a missing secret stop a self-hoster. The document is INSTALL.md.
- **W33** (Meep): The public API is `/api/v1`. Search the comments for words such as "変えると", "変えたら", "消える" and "合わせて変える".

## How it reads

- **W35** (Meep): The text is in the language, and English text in the spelling, that [Language](../../../docs/CODE.md#language) in CODE.md gives it.

## Where text goes

- **W51** (Meep): The documents for developers are those in `docs/` except INSTALL.md. Lines that went stale are the ones that fail it most often.

## AGENTS.md

- **W94** (Meep): "Language" names or links to each kind of text that isn't in English.

## The audit skills

- **W82** (Meep): The shared page is [running-the-app.md](../../skills/audit/running-the-app.md), together with [its part for Meep](../audit/running-the-app.md).
- **W86** (Meep): A rule of `docs/` is left out only for a reason that [Where rules go](../../skills/working-rules/where-rules-go.md#leaving-a-rule-out-of-an-audit) allows.
- **W88** (Meep): The shared page is the one of W82.
