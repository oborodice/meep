# What was left out

First read `.agents/project/audit-architecture/left-out.md` in the root of the project, if it exists: it says what was left out there beyond this page.

What the references of the criteria ([general](../criteria/architecture.md) and [stack](../criteria/stack/architecture.md)) hold that isn't in them, and why.

[Where rules go](../working-rules/where-rules-go.md#leaving-a-rule-out-of-an-audit) says which reasons count for the project's own documents. What another reference asks is in the criteria when it is about how files, folders, settings or versions fit together, and two people who look would agree whether it holds.

## The project's documents

- **The limits of the platform's plan**: `audit-performance` (P71 to P84) and `audit-operations` (part 4).
- **Contents of the logs, image caching, EXIF**: `audit-security` (16.2.5, 14.3.2, M2).
- **What coding agents follow**: `audit-docs` (W64).

## Workers best practices

As of 2026-12-17.

- **Workers Logs**: `audit-operations` (K75, K77).
- **Source maps**: Cloudflare's Vite plugin makes them for the Worker by default since 1.64.0 (at 2.2.3 only while `observability` is on, which K75 of `audit-operations` asks for), and the deploy uploads them. That none is served is 13.4.1 of `audit-security`.
- **Secrets, Web Crypto and capped bodies**: `audit-security` (13.3.1, 7.2.1, 11.2.1, 5.2.1). **Streaming**: `audit-performance` (P81).
- **Static assets, bindings instead of REST APIs**: A24 and A51 look at how they are used.
- **`waitUntil` for work after the response**: A53 looks at promises that nobody waits for.
- **Testing in the Workers runtime**: `audit-tests`.

## Zalando's chapter on compatibility

As of 2027-01-02.

- **Clients accept extensions**: for those who write clients of the API.
- **An error that names the unknown field**: A76 asks only that it is refused. What an answer says is the project's choice.
- **All limits are described**: A58 asks that every answer is described, and B55 of `audit-bugs` that the API does what its description says.
- **Open lists of values**: A55 stops whoever adds a value to a closed one.

## General advice on architecture

Layers, ports and adapters, SOLID and measures such as coupling and instability were not used as a reference: two readers judge the same code differently by them, and no limit says what to do with a measure. The one that is, one entry point for each thing outside, is what [One way in](../criteria/architecture.md#one-way-in-the-network-the-storage-the-shared-helpers) asks.
