# What was left out

What the [checklist](checklist.md)'s references hold that isn't in it, and why.

An item is in the checklist when it is about how files, folders, settings or versions fit together, and two people who look would agree whether it holds.

## ARCHITECTURE.md

- **Imports between the runtimes, and direct use of `fetch`, `indexedDB` and `location.reload`**: `.oxlintrc.json` stops them on every change. A1 asks whether it still covers everything, A19 what it can't see.
- **`document` or Svelte in `shared/`**: the type check stops the first, and `.oxlintrc.json` the second. A48 and A1 ask whether they still do.
- **The free plan's limits**: `audit-performance` and `audit-operations`.
- **Values in `sql`, contents of the logs, image caching, EXIF**: `audit-security`.
- **`seq`, `changeToken`, what each status does to the outbox, telling other tabs after the write, `skipWaiting`**: `audit-sync`. Here A21 asks only that every write is queued, and A61 that a channel's name follows its format.
- **Which category a memo is in**: A15, as one of the decisions made in one place.
- **What coding agents follow, and what only one tool has**: `audit-docs`.

## REVIEWING.md

- **Everything under "Code" that one file shows by itself** (names, order, size of functions and classes, types, nesting, parameters, magic numbers, duplication within a file, members and parameters that nobody uses): `audit-refactoring`. Files and exports that nobody imports are A64.
- **The lists under "Tests" and "Docs and wording"**: `audit-tests` and `audit-docs`.

## CODE.md

- **File names, and importing `shared/` as `#shared/…`**: the neighboring files show the form, and the code works the same without it.

## Workers best practices

As of 2026-12-17.

- **`nodejs_compat`**: on without the flag since the compatibility date 2026-08-04, but the Worker uses nothing of Node.js; `.oxlintrc.json` refuses it, apart from the forms in A8.
- **Source maps, Workers Logs and Traces, structured logs**: `audit-operations`.
- **Secrets, federated credentials, Web Crypto, `passThroughOnException`, streaming and capped bodies**: `audit-security`.
- **Environments, custom domains**: each Meep is deployed once, by its owner. A domain of one's own is set up in Cloudflare, not in Meep.
- **Queues, Workflows, service bindings, Hyperdrive, Durable Objects**: there is one Worker with one database, and its daily job is short.
- **Static assets, bindings instead of REST APIs**: used already; A24 and A51 look at how.
- **`waitUntil` for work after the response**: no route has such work. A53 looks at promises that nobody waits for.
- **Testing in the Workers runtime**: `audit-tests`.

## General advice on architecture

Layers, ports and adapters, SOLID and measures such as coupling and instability were not used as a reference: they say how code could be arranged, not what goes wrong here when it isn't. The one that holds in this app, one entry point for each thing outside, is A19 to A26.
