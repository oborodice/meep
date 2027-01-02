# Architecture: with the tools in round brackets

## Which part depends on which

- **A1** (Oxlint): No file loses a rule because a later entry in `.oxlintrc.json` replaces an earlier one that sets the same rule for the same file.
- **A4** (Oxlint): `import/no-cycle` names the circles, also through a component. With `ignoreTypes` it leaves out those through `import type`, which is gone when the code runs. Two kinds of import it doesn't follow: a dynamic `import()`, and `import { type … }` with types alone, which still loads the file where TypeScript's `verbatimModuleSyntax` is on. Take each of these imports, and see whether the file that it loads leads back to the file that holds the import.

## Packages: adding, raising and removing them

- **A9** (npm): The commands are in `package.json`.
- **A70** (TypeScript): A package that code imports has ES modules and its own types.
- **A72** (npm): For npm's packages, `min-release-age` says how long too. Where the project sets another number besides, for whatever raises its packages, the two are the same for npm's packages, unless there is a reason.

## One way in: the network, the storage, the shared helpers

A24 comes in part from Cloudflare's [Workers best practices](https://developers.cloudflare.com/workers/best-practices/workers-best-practices/).

- **A24** (Workers): R2 is reached only through its binding. Look for a call to Cloudflare's own API.

## Written twice

- **A30** (Vite, Vitest): Look also at the define names that `vite.config.ts` and `vitest.config.ts` both set.

## Settings and configuration

The Worker's configuration is `cloudflare.config.ts` or `wrangler.jsonc`, whichever the project has. A45 and A46, and A43 and A47 in part, come from Cloudflare's [Workers best practices](https://developers.cloudflare.com/workers/best-practices/workers-best-practices/).

- **A43** (Workers, Vitest): Each binding and secret has the same name in the Worker's configuration, the code, `.dev.vars.example` and `vitest.config.ts`; none is missing or unused.
- **A45** (Workers): The Worker's `Env` is generated from the Worker's configuration and written by hand nowhere, apart from the bindings that only the tests have.
- **A46** (Workers): No change of the runtime since `compatibilityDate` touches what the Worker does: read the [flags](https://developers.cloudflare.com/workers/configuration/compatibility-flags/) with a later default date. The tests, the dev server and the deployed Worker run with the same date and flags.
- **A48** (TypeScript, Svelte): Every `.ts` and `.svelte` file is in exactly one `tsconfig.json` that the type check runs, with the types of its own runtime only. The strictness options are the same in all of them.
- **A49** (TypeScript, Vite): Look at `target`, `lib` and Vite's defaults, for the app and for the Service Worker.
- **A50** (npm): The version of Node.js that the project asks for fits `@types/node` and what the scripts use.
- **A51** (Workers): Those who decide it are `runWorkerFirst`, the Worker's routes, the requests that the Service Worker leaves alone, `public/_headers` and the routes of the app.

## The server

A52 and A53 come from Cloudflare's [Workers best practices](https://developers.cloudflare.com/workers/best-practices/workers-best-practices/).

- **A53** (Workers): Every promise in the Worker is awaited, returned or handed to `waitUntil`. This holds also in the middleware and in `scheduled`.
