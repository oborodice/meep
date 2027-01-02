# What was left out

First read `.agents/project/audit-architecture/left-out.md` in the root of the project, if it exists: it says what was left out there beyond this page.

What the references of the criteria ([architecture.md](../criteria/architecture.md)) hold that isn't in them, and why. What was left out of the guide on a tool, such as a framework or a platform, stands in the page that `what-to-read.ts --viewpoint` names together with this one, if it names one.

[Where rules go](../working-rules/where-rules-go.md#leaving-a-rule-out-of-an-audit) says which reasons count for the project's own documents. What another reference asks is in the criteria when it is about how files, folders, settings or versions fit together, and two people who look would agree whether it holds.

## The project's documents

- **The limits of the platform's plan**: `audit-performance` (P71 to P84) and `audit-operations` (part 4).
- **Contents of the logs, image caching, EXIF**: `audit-security` (16.2.5, 14.3.2, M2).
- **What coding agents follow**: `audit-docs` (W64).

## Zalando's chapter on compatibility

As of 2027-01-02.

- **Clients accept extensions**: for those who write clients of the API.
- **An error that names the unknown field**: A76 asks only that it is refused. What an answer says is the project's choice.
- **All limits are described**: A58 asks that every answer is described, and B55 of `audit-bugs` that the API does what its description says.
- **Open lists of values**: A55 stops whoever adds a value to a closed one.

## General advice on architecture

Layers, ports and adapters, SOLID and measures such as coupling and instability were not used as a reference: two readers judge the same code differently by them, and no limit says what to do with a measure. The one that is, one entry point for each thing outside, is what [One way in](../criteria/architecture.md#one-way-in-the-network-the-storage-the-shared-helpers) asks.
