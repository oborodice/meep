# What was left out

What the references of the criteria ([general](../../criteria/architecture.md), [stack](../../criteria/stack/architecture.md) and [project](../../criteria/project/architecture.md)) hold that isn't in them, and why.

[Auditing the whole codebase](../../../docs/REVIEWING.md#auditing-the-whole-codebase) says which reasons count for the project's own documents. What another reference asks is in the criteria when it is about how files, folders, settings or versions fit together, and two people who look would agree whether it holds.

## ARCHITECTURE.md

- **Imports between the runtimes, and direct use of `fetch`, `indexedDB` and `location.reload`**: `.oxlintrc.json` stops them on every change. A1 asks whether it still covers everything, A19 what it can't see.
- **`document` or Svelte in `shared/`**: the type check stops the first, and `.oxlintrc.json` the second. A48 and A1 ask whether they still do.
- **The free plan's limits**: `audit-performance` (P71 to P84) and `audit-operations` (part 4).
- **Values in `sql`, contents of the logs, image caching, EXIF**: `audit-security` (1.2.4, 16.2.5, 14.3.2, M2).
- **`seq`, `changeToken`, what each status does to the outbox, telling other tabs after the write, `skipWaiting`**: `audit-sync` (D9, R1 to R4, N4, T5, V5). Here A21 asks only that every write is queued, and A61 that a channel's name follows its format.
- **Which category a memo is in**: A15, as one of the decisions made in one place.
- **What coding agents follow, and what only one tool has**: `audit-docs` (W64).

## REVIEWING.md

- **Everything under "Code" that one file shows by itself** (names of what is in it, order, size of functions and classes, types, nesting, parameters, magic numbers, duplication within a file, members and parameters that nobody uses): `audit-refactoring` (C1 to C9, C79 to C81, C25 to C39, C47 to C57). Files and exports that nobody imports are A64.
- **Worth**, also of a case that several files share: `audit-refactoring` (C77).
- **The lists under "Tests" and "Docs and wording"**: `audit-tests` and `audit-docs`, whose own `left-out.md` names the rest.

## Workers best practices

As of 2026-12-17.

- **`nodejs_compat`**: on without the flag since the compatibility date 2026-08-04, but the Worker uses nothing of Node.js; `.oxlintrc.json` refuses it, apart from the forms in A8.
- **Workers Logs**: `audit-operations` (K75, K77). **Source maps**: `audit-security` (13.4.1). Traces and structured logs aren't used.
- **Secrets, Web Crypto and capped bodies**: `audit-security` (13.3.1, 7.2.1, 11.2.1, 5.2.1). **Streaming**: `audit-performance` (P81). Federated credentials and `passThroughOnException` aren't used.
- **Environments, custom domains**: each Meep is deployed once, by its owner. A domain of one's own is set up in Cloudflare, not in Meep.
- **Queues, Workflows, service bindings, Hyperdrive, Durable Objects**: there is one Worker with one database, and its daily job is short.
- **Static assets, bindings instead of REST APIs**: used already; A24 and A51 look at how.
- **`waitUntil` for work after the response**: no route has such work. A53 looks at promises that nobody waits for.
- **Testing in the Workers runtime**: `audit-tests`.

## General advice on architecture

Layers, ports and adapters, SOLID and measures such as coupling and instability were not used as a reference: they say how code could be arranged, not what goes wrong here when it isn't. The one that holds in this app, one entry point for each thing outside, is A19 to A26.
