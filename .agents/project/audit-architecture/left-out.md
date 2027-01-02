# What was left out: Meep

What was left out here beyond [the skill's page](../../skills/audit-architecture/left-out.md) and [that of the stack](../../stacks/stack-svelte-cloudflare/parts/audit-architecture/left-out.md), by their headings. A second Worker, an outside service or a second user would change much of this.

## The project's documents

This is ARCHITECTURE.md.

- **Imports between the runtimes, and direct use of `fetch`, `indexedDB` and `location.reload`**: `.oxlintrc.json` stops them on every change. A1 asks whether it still covers everything, A19 what it can't see.
- **`document` or Svelte in `shared/`**: the type check stops the first, and `.oxlintrc.json` the second. A48 and A1 ask whether they still do.
- **`seq`, `changeToken`, what each status does to the outbox, telling other tabs after the write, `skipWaiting`**: `audit-sync` (D9, R1 to R4, N4, T5, V5). Here A21 asks only that every write is queued, and A61 that a channel's name follows its format.
- **Which category a memo is in**: A15, as one of the decisions made in one place.

## Workers best practices

- **`nodejs_compat`**: on without the flag since the compatibility date 2026-08-04, but the Worker uses nothing of Node.js; `.oxlintrc.json` refuses it, apart from the forms in A8.
- **Traces and structured logs, federated credentials, `passThroughOnException`**: not used.
- **Environments, custom domains**: each Meep is deployed once, by its owner. A domain of one's own is set up in Cloudflare, not in Meep.
- **Queues, Workflows, service bindings, Hyperdrive, Durable Objects**: there is one Worker with one database, and its daily job is short.
- **Static assets, bindings instead of REST APIs**: used already.
- **`waitUntil` for work after the response**: no route has such work.

## Zalando's chapter on compatibility

- **Descriptions are open for extension**: nothing in `openapi.yml` forbids more fields.
- **Avoid versioning, and media types instead of a version in the address**: the project chose `/api/v1`, and the [hard rules](../../../AGENTS.md#hard-rules) say when a new version comes.
- **An object at the top of each answer**: the lists and the errors are objects already.
- **Open lists of values**: one place falls short, the `type` of an image, closed to `image/webp`. A55 stops whoever adds a second format.

## General advice on architecture

One entry point for each thing outside is A19 to A26.
