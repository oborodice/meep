# Refactoring: with the tools in round brackets

## Size

- **C4** (Svelte): A component's markup holds one part of the screen. A part with state, effects and handlers that the rest of the component never uses is a component of its own, unless C80 puts one so small back.

## Conditions and failures

- **C19** (TypeScript): Code that goes through the cases of a union type stops the type check when a case is added.
- **C24** (JavaScript): A function waits in one way: no mix of `await` and `.then` without a reason.

## Repetition

- **C27** (Svelte): C25 holds for markup too: elements that differ only in values come from an `{#each}` or a snippet, and a list of classes that several elements share has one place.
- **C28** (browsers): The platform is only what all the browsers that the build supports can do.

## Comments

- **C42** (Svelte, CSS, browsers): A frame let pass, `untrack`, `queueMicrotask`, a way around a browser and `!important` look wrong or needless too: each has its reason beside it.
- **C45** (CSS, Tailwind): A comment or a test's name describes a class by what it does, not by its name: a name goes stale when the class changes, and where Tailwind reads the file, it turns the word into CSS.

## Types

- **C47** (TypeScript): Each asserted type is needed, and a comment says why the assertion holds. `any` is nowhere.
- **C49** (TypeScript): The type of each parameter, field, prop, variable and returned value fits what it holds: no `string` or `number` that takes only certain values, and no optional one that is never missing.
- **C50** (TypeScript): Fields that only come together, or that exclude each other, are a union of shapes, not several optional fields.
- **C51** (TypeScript): A concept that is used in several places has a named type: a shape or union that is written out twice has a name, or is taken from its source (`Pick`, `typeof`, `satisfies`, a schema).
- **C53** (TypeScript): `null` and `undefined` mean different things in a file, or only one of them is used.
- **C54** (Zod, Drizzle): A schema and the type it stands for can't drift apart: a field added to a Zod schema or a Drizzle table stops the type check wherever the type lacks it.

## Offered, and dead

- **C61** (CSS, Tailwind): Every class, variable and rule that `src/app.css` defines has an effect: something in `src/` uses it, and no later rule always wins over it. The reverse holds too: every class in the markup has an effect.

## Components

[[Svelte's best practices](https://svelte.dev/docs/svelte/best-practices).]

- **C62** (Svelte): `$state` holds only what the markup, a `$derived` or an effect reads. A plain variable that looks as if it should be `$state` says why it isn't.
- **C63** (Svelte): Each `$effect` keeps something outside Svelte in step: the page's title, the focus, a timer, storage. One that only sets state is a `$derived`, or belongs in the handler that causes the change. When it must be an effect, a comment says why.
- **C64** (Svelte): An effect does one thing: two that need different values are two effects.
- **C65** (Svelte): Listeners on the window or the document are attributes of `<svelte:window>` and `<svelte:document>`, and work on an element is an attachment, where the component has markup for it.
- **C66** (Svelte): The markup only shows: a condition of several parts, or one that stands twice, is a `$derived` with a name, and a handler of more than one statement is a function in the script.
- **C67** (Svelte): Code that decides from its inputs alone sits outside the component, where a test reaches it without the page, unless C80 puts a file so small back into the component.
- **C68** (Svelte): A component reaches its own elements through `bind:this` or an attachment. Each `querySelector` in a component finds what those can't, and says so by a `data-` attribute or a role, not by a class.
- **C69** (Tailwind, Svelte): Class names stand whole in the code, since Tailwind finds them by reading: conditions choose between whole names in an array or object, and a value from the code goes through `style:`.
- **C70** (Tailwind): Each value in square brackets in a class name has a reason, or has no name in the theme of `src/app.css` and Tailwind's scale.
- **C71** (Svelte): Each `{#key}` says what it throws away on purpose.
- **C72** (Svelte): Nothing uses the features that Svelte replaced, also those that still compile: `use:`, `class:`, `svelte/store`, `createEventDispatcher`, `<svelte:component>`, `on:`.
- **C90** (Oxfmt, Svelte): No closing tag in a `.svelte` file is split (`</button` and `>`). Oxfmt splits it when the line is longer than it allows (100 characters, unless set otherwise): shorten the line, such as by moving the handler into a named function.
- **C91** (Lucide, Svelte): Each icon is imported by its own path, `@lucide/svelte/icons/<name>`: importing from `@lucide/svelte` makes the dev server and the type check read every icon.
- **C92** (Tailwind, daisyUI): Motion that runs alongside daisyUI's uses `ease-[ease-out]`: Tailwind's `ease-out` is a different curve from the `ease-out` of CSS.

## The Worker and the scripts

- **C74** (Drizzle): Each `sql` template does what Drizzle's functions can't, and what it does can be told without running it, from its name or a comment.
