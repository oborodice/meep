# What was left out

First read `.agents/project/audit-refactoring/left-out.md` in the root of the project, if it exists: it says what was left out there beyond this page.

What the references of the criteria ([general](../criteria/refactoring.md) and [stack](../criteria/stack/refactoring.md)) hold that isn't in them, and why.

[Where rules go](../working-rules/where-rules-go.md#leaving-a-rule-out-of-an-audit) says which reasons count for the project's own rules. What another reference asks is in the criteria when one file or component can break it and two people looking at the same code would mostly agree on it.

## What lies between files, and the documents

- **Folders, and code that only another folder uses; code that mostly works on another module's data**: `audit-architecture` (A14, A65, A67 to A69 and A73 to A75). Whether one file holds several concerns, whether a small one has a reason to stand alone, and whether two are one stays here: C2, C80, C81.
- **Duplication across files, and code that does the same as a neighboring file in another way**: `audit-architecture` (A27, A28). Within a file it stays here: C25 to C30. So does a condition that database queries in several files share: C26. Not using a helper that exists is here too (C28), since it shows in the one file.
- **Files and exports that nothing imports**: `audit-architecture` (A64), whose scripts print them. What a class, an object, a function or a component offers and nobody uses stays here: C55, C56.
- **Comments that speak of another file, a document or a tool**: `audit-docs` (W8), which compares both places. Those about the code beside them stay here: C40 to C46.
- **Commands in documents, and procedures left to type by hand**: `audit-docs` (W23 to W25, W74).

## The project's rules for code

- **Whether a number is right** (C96): for the viewpoint it serves; for those about speed, that is P99 of `audit-performance`. That it says where it comes from stays here.
- **The compiler's configuration for each runtime**: `audit-architecture` (A48).
- **The app's size**: `audit-performance` (P91 to P101).

## The smells of Fowler and Beck

- **Loops**: whether a loop or a pipeline reads better is taste, and the chapter names no harm.
- **Message Chains**: when a part of the chain changes, the type check names each place.
- **Data Class**: plain records are right for what is stored and sent. That what a file hands out can't be changed from outside is C16.
- **Long Function, the call for ever smaller functions**: C79 to C81 set the limit.
- **Long Parameter List, a parameter that another one gives**: C8 asks for a reason for a long list, and a short one costs little.
- **Comments, an assertion for a state that has to hold**: C15 asks that a wrong order can't be called, or is named where the calls are declared.
- **Feature Envy, and Shotgun Surgery and Insider Trading between files**: `audit-architecture` (A65; A15, A33 and A35 to A40; A6). Whether two files are one stays here: C81.

## Svelte's best practices

- **`$state.raw` for large values, and `{#key}` for its cost**: speed: `audit-performance`. What `{#key}` throws away is C71.
- **Props that change, keys of `{#each}`, effects that set state too late**: what goes wrong for a person is in `audit-bugs` (B37 to B40). Here C63 asks only what an effect costs a reader.
- **`createSubscriber`**: what an effect may be for is C63, and no harm was found that it misses.
- **`$inspect.trace`**: a tool for looking, not a rule.
- **`export let`, `$:` and slots**: the compiler refuses or warns about them in the components that use runes.

## Fowler's catalog

It lists fixes, not problems, so nothing was taken from it item by item.

## Common rules and measures

- **An upper limit for lines, complexity or nesting**: only C84 sets one, for the lines of a file, and it asks for a reason in a pull request. Of the code that stands, C2 asks whether the file holds several concerns. For the rest, a number doesn't say what to change, and a limit invites splitting for its own sake. `measure.ts` prints the largest as places to read.
- **How much of the code tests cover**: no measure for `audit-tests` either, whose [left-out.md](../audit-tests/left-out.md) says why.
- **Helpers declared above the code that uses them**: both orders are common, and no harm was found. That what belongs together sits together is C38.
- **One way of waiting in a function, either `await` or `.then`**: style. What may have changed since each of them is B31 of `audit-bugs`.
