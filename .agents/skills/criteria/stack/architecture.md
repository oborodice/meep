# Architecture: with the tools in round brackets

## Which part depends on which

- **A1** (Oxlint): No file loses a rule because a later entry in `.oxlintrc.json` replaces an earlier one that sets the same rule for the same file.
- **A4** (Oxlint): `import/no-cycle` names the circles, also through a component. With `ignoreTypes` it leaves out those through `import type`, which is gone when the code runs. Three kinds of import it doesn't follow: a dynamic `import()`, and `import { type … }` and `export { type … } from` with types alone, which still load the file where TypeScript's `verbatimModuleSyntax` is on. `typescript/no-import-type-side-effects` refuses the second where it is on, but not the third. Take each import of these kinds that the lint lets through, and see whether the file that it loads leads back to the file that holds the import.

## Packages: adding, raising and removing them

- **A9** (npm, lefthook, GitHub Actions): The commands are in `package.json`, in `lefthook.yml` and in the workflows.
- **A70** (TypeScript): A package that code imports has ES modules and its own types.
- **A72** (Dependabot, npm): The project says how long in `cooldown.default-days` of `.github/dependabot.yml`, for each kind of package by itself, and for npm's packages in `min-release-age`. Where both are set, they give the same number for npm's packages, unless there is a reason.

## One way in: the network, the storage, the shared helpers

A24 comes in part from Cloudflare's [Workers best practices](https://developers.cloudflare.com/workers/best-practices/workers-best-practices/).

- **A19** (browsers): Look for `fetch` or `indexedDB` through `window`, `self` or `globalThis`, `navigator.sendBeacon`, `EventSource`, `WebSocket`, the URL of an API in an attribute or the CSS, `location.href =`, `history.go()`, and the same in the Service Worker.
- **A23** (browsers): Every access to `localStorage` catches what it may throw: the browser may block storage. One that can't throw at its place needs no `catch`.
- **A24** (Workers, Drizzle): D1 is reached only through Drizzle, and R2 only through its binding. Look for `.prepare(` and a call to Cloudflare's own API.

## Written twice

- **A30** (Vite, Vitest): Look also at the define names that `vite.config.ts` and `vitest.config.ts` both set.

## Settings and configuration

A45 and A46, and A43 and A47 in part, come from Cloudflare's [Workers best practices](https://developers.cloudflare.com/workers/best-practices/workers-best-practices/).

- **A43** (Workers, Vitest): Each binding and secret has the same name in `cloudflare.config.ts`, the code, `.dev.vars.example` and `vitest.config.ts`; none is missing or unused.
- **A45** (Workers): The Worker's `Env` is generated from `cloudflare.config.ts` and written by hand nowhere, apart from the bindings that only the tests have.
- **A46** (Workers): No change of the runtime since `compatibilityDate` touches what the Worker does: read the [flags](https://developers.cloudflare.com/workers/configuration/compatibility-flags/) with a later default date. The tests, the dev server and the deployed Worker run with the same date and flags.
- **A48** (TypeScript, Svelte): Every `.ts` and `.svelte` file is in exactly one `tsconfig.json` that the type check runs, with the types of its own runtime only. The strictness options are the same in all of them.
- **A49** (TypeScript, Vite, Tailwind): Look at `target`, `lib`, and Vite's and Tailwind's defaults, for the app and for the Service Worker.
- **A50** (mise, npm, Dependabot): Node.js in `mise.toml` fits `@types/node`, the workflows and what the scripts use. The tools that no bot raises are those in `mise.toml`, and mise itself in the workflows.
- **A51** (Workers, Workbox): Those who decide it are `runWorkerFirst`, the Worker's routes, the Service Worker's `denylist`, `public/_headers` and the routes of the app.

## The server

A52 and A53 come from Cloudflare's [Workers best practices](https://developers.cloudflare.com/workers/best-practices/workers-best-practices/).

- **A53** (Workers): Every promise in the Worker is awaited, returned or handed to `waitUntil`. This holds also in the middleware and in `scheduled`.

## What was promised

- **A63** (PWA, Service Worker): Look at the manifest's `id` and the address of the Service Worker.
