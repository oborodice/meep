# Refactoring

Each item names what to look at, and what is right. What breaks it is a finding only when its cost is shown, as [What counts as a finding](../skills/audit-refactoring/SKILL.md#what-counts-as-a-finding) says. The brackets give the point of [Code](../../docs/REVIEWING.md#code) in REVIEWING.md that a group comes from, or its other source.

## Size

[Class size, function size, file boundaries, deep nesting, long parameter lists. Printed by [`measure.ts`](../skills/audit-refactoring/scripts/measure.ts).]

- **C1**: In each of the longest functions, look for a stretch that has a comment for what it does and uses few of the function's variables: it is a function of its own, unless it would have to hand back several values.
- **C2**: Each of the largest files holds one concern. Write down its concerns, as "File boundaries" in [Code](../../docs/REVIEWING.md#code) tells them apart, each with its functions and state.
- **C3**: The same within each class and each store, for its responsibilities ("Class size" there).
- **C4**: A component's markup holds one part of the screen. A part with state, effects and handlers that the rest of the component never uses is a component of its own.
- **C6**: The steps of a function are on one level: no stretch works out by hand (indexes, dates, positions, parsing) what the steps next to it leave to named functions.
- **C7**: In each function that is nested deeply, look for a branch that only ends the function and doesn't come first, and for an inner loop with work of its own and no name.
- **C8**: Values that are handed together through two functions or more are one object with a type, above all in the functions with many parameters.
- **C9**: Read each call that [`spots.ts`](../skills/audit-refactoring/scripts/spots.ts) prints: does it say what `true` means? A boolean that is only stored or passed on as a value is right; one that chooses between two behaviors becomes two functions, or an option that the call names.

## State

[Primitive obsession, types. Variables outside functions, `$state`, and fields of classes.]

- **C10**: Variables that describe one thing can't contradict each other. For each group of flags and of "current" values in a file, write down the combinations and look for one that means nothing: a single value with a type for each case rules it out.
- **C11**: State kept in several places for the same ID or element ends in one place. Follow each way that the thing ends: all of them go through the same function.
- **C12**: What can be worked out from other state is worked out, not stored and kept in step by hand.
- **C13**: A variable has one meaning from start to end: none is reused for something else, and no value such as `-1`, `""` or `null` means two things.
- **C14**: State lives no wider than its use: no variable of the file that one function needs, no field that one method needs, no parameter kept as a field for nothing.
- **C15**: Calls that only work in a certain order can't be made in another, or say so where they are declared: starting before using, stopping before starting again, cleaning up after.
- **C16**: What a file hands out from its state can't be changed from outside: it is `readonly`, or a copy.
- **C17**: A function whose name asks something (`is…`, `get…`, `find…`, a getter) changes nothing.

## Conditions and failures

[Deep nesting, inconsistency, duplication.]

- **C18**: The same question is asked in one place of a file. Look for a condition, or a `switch` over the same cases, that stands in several functions.
- **C19**: Code that goes through the cases of a union type stops the type check when a case is added. Add one to each union that has a `switch` or a chain of `if`, and run `npm run check`: where it stays silent, see what the new case does.
- **C20**: A condition of three parts or more, or with a negated group, has a name that says what it means.
- **C21**: A special case (nothing there, empty, the first time) is settled once, at the start, not asked for again at each step.
- **C22**: The functions of a file tell their callers about failure in one way: by throwing, by a returned value or by a callback. Where they differ, the comment or the type says it.
- **C23**: A `try` holds only the statements whose failure its `catch` is meant for, and the `catch` says which failure that is.
- **C24**: A function waits in one way: no mix of `await` and `.then` without a reason.

## Repetition

[Duplication, inconsistency, existing patterns.]

- **C25**: For each pair that [`repeats.ts`](../skills/audit/scripts/code/repeats.ts) prints: does a change to one need the same change to the other? Then it stands once. Two that only look alike and change for different reasons are right.
- **C26**: The same for what is too small for the script: an expression, a formula or a query condition that stands three times in a file.
- **C27**: The same for markup: elements that differ only in values come from an `{#each}` or a snippet, and a list of classes that several elements share has one place.
- **C28**: Nothing is written by hand that an existing helper, a package already installed or the platform does. Look in `shared/`, `src/lib/` and `scripts/` for the helpers, and at `package.json` for the packages. The browsers that the build supports limit the platform. Nothing that [App size](../../docs/CODE.md#app-size) rules out is there: no list kept by hand, no code that relies on a tool's internals.
- **C29**: Two values that must stay the same in one file are written once. Search the comments for what asks a person to keep them in step (同じ, そろえる, 合わせる, 変えたら), and see whether one could be taken from the other.
- **C30**: Operations of one kind in a file (add, rename and delete, or sending and receiving) are built alike: the same steps in the same order, the same kind of answer. A difference has a reason.

## Names

[Names, magic numbers and strings.]

- **C31**: Read the body of every exported function and of every function longer than a few lines, and compare it with the name. Look for one that does more than its name, or something else.
- **C32**: One word stands for one thing in a file, and it is the word that the types, `docs/` and the neighboring files use. No word stands for two things.
- **C33**: A boolean's name reads as a statement that is true or false, without a "not" in it.
- **C34**: A name says what kind of value it holds where that can be mistaken: an ID or the thing itself, a count or a position, and the unit of a number (`_MS`, `_PX`).
- **C35**: A name of one or two letters is used within a few lines of where it is set.
- **C36**: Go through each number that `spots.ts` prints. It may stay without a name when it stands once beside a comment that says what it is. Look in `shared/time.ts` and the other constants for one that holds it already. A limit, a time or a size that isn't a choice about the product rests on a measurement or a guideline, which its comment or the commit that set it names.
- **C37**: Each string that `spots.ts` prints and that several places must spell alike (a key, an event, a selector, an attribute) is a constant or a type.

## Order

[Definition order.]

- **C38**: Look for code that uses a constant, a type or a helper declared below it, for a variable declared far from the functions that use it, and for a helper between two unrelated functions.
- **C39**: Inside a function, a value is set right before its use, not at the top for a use far below.

## Comments

[Comments; [Comments](../../docs/CODE.md#comments) and [Where text goes](../../docs/REVIEWING.md#where-text-goes) for what they hold.]

- **C40**: Read each comment against the code below it: it is true as the code is now (the names, the numbers, the order, the cases), and says something that the code doesn't. One that speaks of another file is `audit-docs`'s.
- **C42**: What looks wrong or needless has its reason beside it: a wait or a frame let pass, `untrack`, `queueMicrotask`, an order that matters, a way around a browser, `!important`, a cast.
- **C43**: No comment does the work of a name, a type or a function: a heading inside a long function, a list of which combinations are allowed, a word explained at each use.
- **C44**: A reason stands once. Where several comments in a file repeat one, it belongs at the declaration. No Japanese comment repeats the English text that goes into `openapi.yml`.
- **C45**: No comment tells how the code used to be, unless that explains why it is as it is. Look also for what [Comments](../../docs/CODE.md#comments) and [Where text goes](../../docs/REVIEWING.md#where-text-goes) keep out: the name of a class, and a file that isn't in the repository.
- **C46**: No code is commented out, and no note of unfinished work (which `spots.ts` prints) stands without a reason why it waits.

## Form

[[Language](../../docs/CODE.md#language) and [Conventions](../../docs/CODE.md#conventions) in CODE.md, [Look](../../docs/UI.md#look) in UI.md.]

- **C78**: Comments and messages keep to "Language". Of "Conventions", look for closing tags that Oxfmt split. Of "Look", look for icons that aren't imported each by its own path, and for Tailwind's `ease-out` beside daisyUI's motion. `git grep` finds most of these.

## Types

[Types, primitive obsession.]

- **C47**: Each asserted type is needed: go through all that `spots.ts` prints, take each one out and run `npm run check`. Where the check then fails, a comment says why the assertion holds. `any` is nowhere.
- **C48**: Each check that is turned off, which `spots.ts` prints, is still needed: remove the line and run `npm run check` and `npm run lint`. Its reason stands beside it.
- **C49**: For each parameter, field and prop, compare the type with what it is given: a `string` or `number` that takes only certain values, or an optional one that is never missing.
- **C50**: Fields that only come together, or that exclude each other, are a union of shapes, not several optional fields.
- **C51**: A shape or union that is written out twice in a file has a name, or is taken from its source (`Pick`, `typeof`, `satisfies`, a schema).
- **C52**: A string or number that stands for something with rules of its own uses the type or helper that exists for it. Look for keys glued together from parts and taken apart again.
- **C53**: `null` and `undefined` mean different things in a file, or only one of them is used.
- **C54**: A schema and the type it stands for can't drift apart: add a field to a Zod schema and to a Drizzle table, and see that the type check stops wherever the type lacks it. IndexedDB has no schema of its own: `MeepDB` in `shared/db/schema.ts` stores the types of `shared/` as they are. Add a field to one of those, and see that every list that names its fields stops too.

## Offered, and dead

[Public and private, dead code, needless abstraction. Printed by [`unused.ts`](../skills/audit-refactoring/scripts/unused.ts).]

- **C55**: Settle each printed member by "Public and private" in REVIEWING.md: what nothing uses, what only its own file uses, and what only tests use.
- **C56**: Each printed parameter and prop: what no place gives goes, and what every place gives the same is written inside. One that only tests give is right for what lies outside the code, such as the clock.
- **C57**: Every branch can be reached. For each `default`, `else`, `??` and early return that looks like a guard, find the caller that needs it. The types may already rule it out.
- **C58**: Code for older data or versions says which release still needs it, and that release can still be updated from. `git show v0.1.0:<file>` shows a file as that release has it, and `git tag` lists the releases.
- **C59**: Every returned value and callback is of use to a caller: none is always ignored, always the same or always empty.
- **C60**: List what has one use: each function, class or component that only passes on what it gets, and each option, type parameter or layer. A reason stands beside it.
- **C61**: Every class, variable and rule that `src/app.css` defines has an effect: something in `src/` uses it, and no later rule always wins over it. The reverse holds too: every class in the markup has an effect.

## Worth

[Worth.]

- **C77**: Each special case, state, file and layer that serves only a rare situation is worth the code that stays, its tests included. Go through them as [Code that isn't worth keeping](../skills/audit-refactoring/SKILL.md#code-that-isnt-worth-keeping) says.

## Components

[[Svelte's best practices](https://svelte.dev/docs/svelte/best-practices).]

- **C62**: `$state` holds only what the markup, a `$derived` or an effect reads. A plain variable that looks as if it should be `$state` says why it isn't.
- **C63**: Each `$effect` keeps something outside Svelte in step: the page's title, the focus, a timer, storage. One that only sets state is a `$derived`, or belongs in the handler that causes the change. When it must be an effect, a comment says why.
- **C64**: An effect does one thing: two that need different values are two effects.
- **C65**: Listeners on the window or the document are attributes of `<svelte:window>` and `<svelte:document>`, and work on an element is an attachment, where the component has markup for it.
- **C66**: The markup only shows: a condition of several parts, or one that stands twice, is a `$derived` with a name, and a handler of more than one statement is a function in the script.
- **C67**: Code that decides from its inputs alone sits outside the component, where a test reaches it without the page.
- **C68**: A component reaches its own elements through `bind:this` or an attachment. Each `querySelector` in a component finds what those can't, and says so by a `data-` attribute or a role, not by a class.
- **C69**: Class names stand whole in the code, since Tailwind finds them by reading: conditions choose between whole names in an array or object, and a value from the code goes through `style:`.
- **C70**: Each value in square brackets in a class name has a reason, or has no name in the theme of `src/app.css` and Tailwind's scale.
- **C71**: Each `{#key}` says what it throws away on purpose.
- **C72**: Nothing uses the features that Svelte replaced, also those that still compile: `use:`, `class:`, `svelte/store`, `createEventDispatcher`, `<svelte:component>`, `on:`.

## The Worker and the scripts

[[Server](../../docs/ARCHITECTURE.md#server) in ARCHITECTURE.md, [Scripts](../../docs/CODE.md#scripts) in CODE.md, and fixed procedures in REVIEWING.md.]

- **C73**: A route's handler reads as its steps: take the input, act, answer. A query condition that several queries share has a name.
- **C74**: Each `sql` template does what Drizzle's functions can't, and what it does can be told without running it, from its name or a comment. Column and table names in it come from the schema objects.
- **C75**: Each script has the form that CODE.md asks. `run-directly.test.ts` checks only that it starts, refuses an unknown flag with a usage that names the script, and holds no `node` or `npm run` command for something that doesn't exist.
- **C76**: In a script, deciding is apart from running commands and printing, so that a test can give it values.
