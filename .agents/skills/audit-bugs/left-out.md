# What was left out

What the references of the criteria ([general](../criteria/bugs.md), [stack](../criteria/stack/bugs.md) and [project](../../project/criteria/bugs.md)) hold that isn't in them, and why.

[Where rules go](../working-rules/where-rules-go.md#leaving-a-rule-out-of-an-audit) says which reasons count for the project's own rules. Otherwise an item is in the criteria when the kind of mistake can happen on one device with a working connection, or in a script, and looking for it can find one that isn't known yet.

## Kinds of past bugs

These came up in this repository, but another viewpoint looks for them:

- **Changes lost or undone between tabs, devices and versions, and by failed requests or full storage**: `audit-sync`, and so is text typed right before the page closes or reloads. What a slow answer does on the same device stays here: B31, B32.
- **Focus that falls to the page, names and notices for screen readers, contrast**: `audit-accessibility`.
- **Parts that are off by a few pixels, overlap or look cramped**: `audit-usability`. What code measures stays here: B43 to B46.
- **Requests, rows and storage spent for nothing**: `audit-performance`.
- **Contents kept after deletion, uploads without a limit, sign-in counts**: `audit-security`.
- **Deploying, the daily jobs and license notices**: `audit-operations`. The day on which the trash is emptied (B18) and writing after a wait (B36) stay here, in the jobs too. The scripts' own mistakes stay here (B57 to B63), apart from a failing step or a limit of Cloudflare's in a deploy or an update.
- **Tests that pass on broken code or fail by chance**: `audit-tests`.
- **Comments and documents that are no longer true, steps that don't run as written**: `audit-docs`, and for comments about the code beside them C40 of `audit-refactoring`.

## The criteria on tests, code and documents

- **Network errors, 400, 401, 409 and 5xx, IndexedDB write failures, blocked storage, other tabs and old versions**: `audit-sync` (N1 to N10, S1 to S6, T1 to T7, V1 to V5).
- **Keyboard use, focus, screen readers, themes**: `audit-accessibility` (2.1.1, M1, 4.1.2, 4.1.3, 1.4.3) and `audit-usability` (U29).
- **Whether a test exists for each branch, and the criteria on code and documents**: `audit-tests` (T41, T43 to T90, T99, T100), every item of `audit-refactoring`, with A12 to A15, A27 to A29, A64, A65 and A67 to A69 and A73 to A75 of `audit-architecture`, and W34, W35, W93 and W41 to W56 of `audit-docs`.

## Svelte's best practices

Breaking these costs speed, size or clarity, but shows a person nothing wrong here, so others ask those that apply:

- **`$state` only for what is reactive**: C62 of `audit-refactoring`. **`$state.raw` for large objects**: P33 of `audit-performance`. State that should be reactive and isn't is B38.
- **`$inspect.trace`**: a tool for looking, not a rule.
- **`{#key}` used sparingly**: C71 and P34. What it throws away when it runs is B4.
- **`<svelte:window>` instead of `onMount` for listeners, snippets, CSS variables, legacy features**: C65, C27, C69 and C72. Styling child components isn't used. A listener that isn't removed is B41.
- **Context instead of shared modules**: it protects users from each other on a server that renders pages; nothing here does.
- **Async Svelte**: not used.
