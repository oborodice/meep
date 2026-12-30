# What was left out

What the [checklist](checklist.md)'s references hold that isn't in it, and why.

An item is in the checklist when one file or component can break it, when two people looking at the same code would mostly agree on it, and when nothing checks it already.

## REVIEWING.md, Code

- **Worth**: it weighs a change before it is merged. Of code that is there, the cost has to be shown, as [What counts as a finding](SKILL.md#what-counts-as-a-finding) says.
- **Folders, and code in the file its concern belongs to; code that mostly works on another module's data**: `audit-architecture` (A13, A14, A65). Whether one file holds several concerns stays here: C2.
- **Duplication across files, and code that does the same as a neighboring file in another way**: `audit-architecture`. Within a file it stays here: C25 to C30. Not using a helper that exists is here too (C28), since it shows in the one file.
- **Files and exports that nothing imports**: `audit-architecture`, whose scripts print them. What a class, an object, a function or a component offers and nobody uses stays here: C55, C56.
- **Comments that speak of another file, a document or a tool**: `audit-docs`, which compares both places. Those about the code beside them stay here: C40 to C46.
- **Commands in documents, and procedures left to type by hand**: `audit-docs`. The form of the scripts stays here: C75.

## CODE.md

- **Language**: a slip costs nobody anything when changing the code, so it is mentioned at most under "Outside the viewpoint".
- **Numbers based on measurements**: whether a limit is right is for the viewpoint it serves, such as `audit-performance`. That it says where it comes from is C36.
- **`tsconfig.json` for each runtime**: `audit-architecture` (A48).
- **File names, and how `shared/` is imported**: nobody looks at them, for the reason in `audit-architecture`'s [left-out.md](../audit-architecture/left-out.md#codemd).
- **Workflows**: `audit-security`.
- **`bind:this` to a property that isn't `$state`, listeners that go with a component, `isImeKey`, `observeNear`**: breaking them makes a mistake: `audit-bugs`.
- **App size**: `audit-performance`.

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

- **A limit for lines, complexity or nesting**: a number says nothing about whether the code is hard to change, and a limit invites splitting for its own sake. `measure.ts` prints the largest as places to read.
- **How much of the code tests cover**: `audit-tests`.
