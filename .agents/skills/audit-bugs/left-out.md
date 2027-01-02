# What was left out

First read `.agents/project/audit-bugs/left-out.md` in the root of the project, if it exists: it says what was left out there beyond this page.

What the references of the criteria ([general](../criteria/bugs.md) and [stack](../criteria/stack/bugs.md)) hold that isn't in them, and why.

[Where rules go](../working-rules/where-rules-go.md#leaving-a-rule-out-of-an-audit) says which reasons count for the project's own rules. Otherwise an item is in the criteria when the kind of mistake can happen on one device with a working connection, or in a script, and looking for it can find one that isn't known yet.

## Kinds of past bugs

These came up, but another viewpoint looks for them:

- **Focus that falls to the page, names and notices for screen readers, contrast**: `audit-accessibility`.
- **Keys that go on into another text**, after what had the focus went away: `audit-accessibility` (M8, M9).
- **Parts that are off by a few pixels, overlap or look cramped**: `audit-usability`. What code measures stays here: B43 to B46.
- **Requests, rows and storage spent for nothing**: `audit-performance`.
- **Contents kept after deletion, uploads without a limit, sign-in counts**: `audit-security`.
- **Deploying, scheduled jobs and license notices**: `audit-operations`. The scripts' own mistakes stay here (B57 to B63, B67), apart from a failing step or a limit of the platform's in a deploy or an update.
- **Tests that pass on broken code or fail by chance**: `audit-tests`.
- **Comments and documents that are no longer true, steps that don't run as written**: `audit-docs`, and for comments about the code beside them C40 of `audit-refactoring`.

## The criteria on tests, code and documents

- **Keyboard use, focus, screen readers, themes**: `audit-accessibility` (2.1.1, M1, 4.1.2, 4.1.3, 1.4.3) and `audit-usability` (U29).
- **Whether a test exists for each branch, and the criteria on code and documents**: `audit-tests` (T41, T43 to T90, T99, T100), every item of `audit-refactoring`, with A11, A14, A15, A27 to A29, A64, A65 and A67 to A69 and A73 to A75 of `audit-architecture`, and W34, W35, W93, W95 to W100 and W41 to W56 of `audit-docs`.

## Svelte's pages

Breaking these rules of the best practices costs speed, size or clarity, but shows a person nothing wrong, so others ask those that apply:

- **`$state` only for what is reactive**: C62 of `audit-refactoring`. **`$state.raw` for large objects**: P33 of `audit-performance`. State that should be reactive and isn't is B38.
- **`$inspect.trace`**: a tool for looking, not a rule.
- **`{#key}` used sparingly**: C71 and P34. What it throws away when it runs is B4.
- **`<svelte:window>` instead of `onMount` for listeners, snippets, CSS variables, legacy features**: C65, C27, C69 and C72. A listener that isn't removed is B41.

Of the page on `$effect`:

- **`$effect.pre`, `$effect.tracking`, `$effect.pending`, `$effect.root`**: the page says what they do, and asks for nothing.
- **Linked values through callbacks, not effects**: B37, and C63 of `audit-refactoring`.
