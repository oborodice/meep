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

- **Workers Logs**: `audit-operations` (K75, K77). **Source maps**: `audit-security` (13.4.1).
- **Secrets, Web Crypto and capped bodies**: `audit-security` (13.3.1, 7.2.1, 11.2.1, 5.2.1). **Streaming**: `audit-performance` (P81).
- **Static assets, bindings instead of REST APIs**: A24 and A51 look at how they are used.
- **`waitUntil` for work after the response**: A53 looks at promises that nobody waits for.
- **Testing in the Workers runtime**: `audit-tests`.

## General advice on architecture

Layers, ports and adapters, SOLID and measures such as coupling and instability were not used as a reference: they say how code could be arranged, not what goes wrong when it isn't. The one that is, one entry point for each thing outside, is what [One way in](../criteria/architecture.md#one-way-in-the-network-the-storage-the-shared-helpers) asks.
