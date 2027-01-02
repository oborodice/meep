# What was left out: Meep

What was left out here beyond [the skill's page](../../skills/audit-refactoring/left-out.md) and [that of the stack](../../stacks/stack-svelte-cloudflare/parts/audit-refactoring/left-out.md), by their headings.

## What lies between files, and the documents

- **Commands in documents, and procedures left to type by hand**: the form of the scripts stays here: C75.

## The project's rules for code

These are CODE.md. The compiler's configuration is a `tsconfig.json` for each runtime.

- **File names, and how `shared/` is imported**: `audit-architecture` (A66).
- **`isImeKey`**: `audit-bugs` (B9). **`observeNear`**: `audit-architecture` (A26).

## The smells of Fowler and Beck

- **Refused Bequest**: the only classes that extend another are errors.

## Svelte's best practices

- **Styling child components, and context**: the app uses neither. Its styles are Tailwind classes, and components get what they need through props and the stores.
- **Context against leaks between users, no `browser` checks in effects, async Svelte**: no server renders the page, and the last isn't used.
- **Function bindings**: one place uses one (`Notices.svelte`), and no other was found that needs one.
- **No destructuring of an item of `{#each}` that is changed**: the two places that take an item apart don't change it.

## Fowler's catalog

Its fixes that need subclasses don't apply, for the same reason as Refused Bequest.
