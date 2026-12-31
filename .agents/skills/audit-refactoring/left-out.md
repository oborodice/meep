# What was left out

What the references of the criteria ([general](../../criteria/refactoring.md), [stack](../../criteria/stack/refactoring.md) and [project](../../criteria/project/refactoring.md)) hold that isn't in them, and why.

[Auditing the whole codebase](../../../docs/REVIEWING.md#auditing-the-whole-codebase) says which reasons count for REVIEWING.md and CODE.md. What another reference asks is in the criteria when one file or component can break it and two people looking at the same code would mostly agree on it.

## REVIEWING.md, Code

- **Folders, and code in the file its concern belongs to; code that mostly works on another module's data**: `audit-architecture` (A13, A14, A65). Whether one file holds several concerns, whether a small one has a reason to stand alone, and whether two are one stays here: C2, C80, C81.
- **Duplication across files, and code that does the same as a neighboring file in another way**: `audit-architecture` (A27, A28). Within a file it stays here: C25 to C30. Not using a helper that exists is here too (C28), since it shows in the one file.
- **Files and exports that nothing imports**: `audit-architecture` (A64), whose scripts print them. What a class, an object, a function or a component offers and nobody uses stays here: C55, C56.
- **Comments that speak of another file, a document or a tool**: `audit-docs` (W8), which compares both places. Those about the code beside them stay here: C40 to C46.
- **Commands in documents, and procedures left to type by hand**: `audit-docs` (W23 to W25, W74). The form of the scripts stays here: C75.

## CODE.md

- **Numbers based on measurements**: whether a number is right is for the viewpoint it serves; for those about speed, that is P99 of `audit-performance`. That it says where it comes from is C36.
- **`tsconfig.json` for each runtime**: `audit-architecture` (A48).
- **File names, and how `shared/` is imported**: `audit-architecture` (A66).
- **Workflows**: `audit-security` (M10, M12). Their `timeout-minutes` are T9 of `audit-tests`.
- **`bind:this` to a property that isn't `$state`, `isImeKey`**: `audit-bugs` (B42, B9). **`observeNear`**: `audit-architecture` (A26).
- **Listeners that go with a removed component**: asked of the change that removes it. Of the code that stands, B25 of `audit-bugs` asks it for Esc.
- **App size**: `audit-performance` (P91 to P98). What it says of the code is C28.

## Svelte's best practices

- **`$state.raw` for large values, and `{#key}` for its cost**: speed: `audit-performance`. What `{#key}` throws away is C71.
- **Props that change, keys of `{#each}`, effects that set state too late**: what goes wrong for a person is in `audit-bugs` (B37 to B40). Here C63 asks only what an effect costs a reader.
- **`$inspect.trace`**: a tool for looking, not a rule.
- **Styling child components, and context**: the app uses neither. Its styles are Tailwind classes, and components get what they need through props and the stores.
- **Context against leaks between users, no `browser` checks in effects, async Svelte**: no server renders the page, and the last isn't used.
- **`export let`, `$:` and slots**: the compiler refuses or warns about them in the components that use runes.

## Fowler's catalog

It lists fixes, not problems, so nothing was taken from it item by item. Its fixes that need subclasses don't apply: the code has classes, but no hierarchies.

## Common measures

- **A limit for lines, complexity or nesting**: the one that "File boundaries" sets for a file asks for a reason in a pull request, so it is asked of the change. Of the code that stands, C2 asks whether the file holds several concerns. For the rest, a number says nothing about whether the code is hard to change, and a limit invites splitting for its own sake. `measure.ts` prints the largest as places to read.
- **How much of the code tests cover**: no measure for `audit-tests` either, whose [left-out.md](../audit-tests/left-out.md) says why.
