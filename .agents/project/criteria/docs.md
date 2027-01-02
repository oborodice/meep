# Documents: Meep

## What each document states

- **W1** (Meep): The GIF in README.md shows the app as it looks and works today, and its text alternative says what happens in it.
- **W2** (Meep): INSTALL.md, Requirements and Deploy: the browsers against the build's targets and the features the code uses without a fallback; the Node.js version, the CLI, and what `npm run deploy` does, asks, prints and creates (`scripts/deploy.ts`, `cloudflare.config.ts`).
- **W3** (Meep): INSTALL.md, Configuration and External API: each setting, its default and every place it is used (`app.config.ts`, `vite/app-config.ts`, a search for its name); what happens when a secret is missing or changed; which characters each may hold, and that such a value reaches the Worker as written.
- **W4** (Meep): INSTALL.md, Maintenance: what an update does and when it stops (`scripts/update.ts`); how long a device stays signed in, and what changing a secret does (`worker/app/auth.ts`); each query against `worker/schema.ts`; what signing out, locking out, and a database set back or made anew leave on a device.
- **W5** (Meep): CONTRIBUTING.md: what each command does, what `npm ci` and the pre-commit hook do (`package.json`, `lefthook.yml`), what CI runs (`.github/workflows/`), the notes on the local D1, how the API reference is published. MAINTAINING.md: what each command does, and what it says of CI, Dependabot and the release notes (`.github/`).
- **W6** (Meep): The document on the packages is DEPENDENCIES.md. Look there also at where packages go, `.npmrc`, `allowScripts` and what Dependabot covers.
- **W7** (Meep): `openapi.yml` describes what `worker/v1/` does.
- **W8** (Meep): Search every file in git, also those in `.agents/`, `.github/`, `migrations/`, `public/` and at the root, for comments that name a file or a tool. Include the examples in `app.config.ts` and `.dev.vars.example`, which self-hosters copy.
- **W10** (Meep): The document on the architecture is ARCHITECTURE.md. Look there also at what the client does on each status (`shared/send.ts`), and at the channels, locks and `localStorage` keys.

## Steps

- **W21** (Meep): Follow "Deploy" in INSTALL.md up to the deploy, and "Development" in CONTRIBUTING.md to the app in a browser.
- **W22** (Meep): Follow INSTALL.md's "Updating" through `scripts/update.ts`, and MAINTAINING.md's "Releasing".

## What is missing

- **W31** (Meep): The settings are in `app.config.ts` and `.dev.vars.example`, the scripts in `package.json` and `scripts/`.
- **W32** (Meep): The errors are those with which `deploy.ts`, `update.ts`, the build's own checks and a missing secret stop a self-hoster. The document is INSTALL.md.
- **W33** (Meep): The public API is `/api/v1`.

## How it reads

- **W35** (Meep): The text is in the language, and English text in the spelling, that [Language](../../../docs/CODE.md#language) in CODE.md gives it.

## Where text goes

- **W51** (Meep): The documents for developers are those in `docs/` except INSTALL.md.

## AGENTS.md

- **W94** (Meep): "Language" names or links to each kind of text that isn't in English.

## The audit skills

`.agents/skills/audit/` and each `audit-<viewpoint>/` beside it. Every change to one of them, to the criteria, or to something in the app that an item names. Look at every specialist for each of these, this one included.

- **W84** (Meep): Every item can still be met or broken by the app. None asks for something that was removed or decided otherwise in `docs/`.
- **W85** (Meep): [audit: needs all that changed since the last audit] What the app has gained since the criteria were last changed is covered.
- **W86** (Meep): Each reason in `left-out.md` still holds: what isn't used is still not used, and what was left to another specialist is in that one's criteria. A rule of `docs/` is left out only for a reason that [Where rules go](../../skills/working-rules/where-rules-go.md#leaving-a-rule-out-of-an-audit) allows.
- **W87** (Meep): The lines between the specialists meet. For each "belongs to", the other skill takes it. Nothing is claimed by two or refused by both.
- **W88** (Meep): A specialist's own rule for what is a finding is no looser than that of [common.md](../../skills/audit/common.md), except that a break of a rule of `docs/`, or of an item that the specialist's skill names for this, may be a low finding without a harm to name.
- **W101** (Meep): The references of an audit say why each guide from outside was chosen. One reason serves a group, such as the maker's own pages on its platform. An audit that follows no guide from outside says why. Each reason holds today and can be checked, in the guide itself or in the issue or pull request that brought it in. Where none is known, ask the maintainer instead of making one up.
