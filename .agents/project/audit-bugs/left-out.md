# What was left out: Meep

What was left out here beyond [the skill's page](../../skills/audit-bugs/left-out.md), by its headings.

## Kinds of past bugs

- **Changes lost or undone between tabs, devices and versions, and by failed requests or full storage**: `audit-sync`, and so is text typed right before the page closes or reloads. What a slow answer does on the same device stays here: B31, B32.
- **Deploying, scheduled jobs and license notices**: the day on which the trash is emptied (B18) and writing after a wait (B36) stay here, in the daily jobs too.

## The criteria on tests, code and documents

- **Network errors, 400, 401, 409 and 5xx, IndexedDB write failures, blocked storage, other tabs and old versions**: `audit-sync` (N1 to N10, S1 to S6, T1 to T7, V1 to V5).

## Svelte's best practices

- **Styling child components**: not used.
- **Context instead of shared modules**: it protects users from each other on a server that renders pages; nothing here does.
- **Async Svelte**: not used.
