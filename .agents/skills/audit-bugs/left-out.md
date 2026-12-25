# What was left out

What the [checklist](checklist.md)'s references hold that isn't in it, and why.

An item is in the checklist when the kind of mistake can happen on one device with a working connection, or in a script, and looking for it can find one that isn't known yet.

## Kinds of past bugs

These came up in this repository, but another viewpoint looks for them:

- **Changes lost or undone between tabs, devices and versions, and by failed requests or full storage**: `audit-sync`, and so is text typed right before the page closes or reloads. What a slow answer does on the same device stays here: B31, B32.
- **Focus that falls to the page, names and notices for screen readers, contrast**: `audit-accessibility`.
- **Parts that are off by a few pixels, overlap or look cramped**: `audit-usability`. What code measures stays here: B43 to B46.
- **Requests, rows and storage spent for nothing**: `audit-performance`.
- **Contents kept after deletion, uploads without a limit, sign-in counts**: `audit-security`.
- **Deploying, the daily jobs and license notices**: `audit-operations`. The day on which the trash is emptied (B18) and writing after a wait (B36) stay here, in the jobs too. The scripts' own mistakes stay here: B57 to B63.
- **Tests that pass on broken code or fail by chance**: `audit-tests`.
- **Comments and documents that are no longer true, steps that don't run as written**: `audit-docs`.

## REVIEWING.md

- **Network errors, 400, 401, 409 and 5xx, IndexedDB write failures, blocked storage, other tabs and old versions**: `audit-sync`.
- **Keyboard use, focus, screen readers, themes**: `audit-accessibility` and `audit-usability`.
- **Whether a test exists for each branch, and the lists under "Code" and "Docs and wording"**: `audit-tests`, `audit-refactoring` and `audit-docs`.

## Svelte's best practices

Left out because breaking them costs speed, size or clarity, but shows a person nothing wrong here:

- **`$state` only for what is reactive, and `$state.raw` for large objects**: speed. State that should be reactive and isn't is B38.
- **`$inspect.trace`**: a tool for looking, not a rule.
- **`{#key}` used sparingly**: speed. What it throws away when it runs is B4.
- **`<svelte:window>` instead of `onMount` for listeners, snippets, CSS variables, styling child components, legacy features**: style. A listener that isn't removed is B41.
- **Context instead of shared modules**: it protects users from each other on a server that renders pages; nothing here does.
- **Async Svelte**: not used.
