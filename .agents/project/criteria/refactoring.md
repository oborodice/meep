# Refactoring: Meep

## Names

- **C36** (Meep): A number without a name isn't one that `shared/time.ts` holds already.

## Comments

- **C45** (Meep): Where Tailwind reads the file, it also turns the name of a class into CSS.

## Form

[[Language](../../../docs/CODE.md#language) in CODE.md.]

- **C78** (Meep): Comments and messages keep to "Language".

## Types

- **C47** (Meep): A `!` on an element taken by its number or key, in what ships, stands only where [Conventions](../../../docs/CODE.md#conventions) allows it, which also says when it needs a comment.
- **C54** (Meep): A schema and the type it stands for can't drift apart: a field added to a Zod schema or a Drizzle table stops the type check wherever the type lacks it. IndexedDB has no schema of its own: `MeepDB` in `shared/db/schema.ts` stores the types of `shared/` as they are. A field added to one of those stops the type check at every list that names its fields.

## Offered, and dead

- **C61** (Meep): The CSS is `src/app.css`, and what uses it is in `src/`.

## Components

- **C69** (Meep): Class names stand whole in the code, since Tailwind finds them by reading: conditions choose between whole names in an array or object, and a value from the code goes through `style:`.
- **C70** (Meep): Each value in square brackets in a class name has a reason, or has no name in the theme of `src/app.css` and Tailwind's scale.
- **C90** (Meep): No closing tag in a `.svelte` file is split (`</button` and `>`). Oxfmt splits it when the line is longer than it allows (100 characters, unless set otherwise): shorten the line, such as by moving the handler into a named function.
- **C91** (Meep): Each icon is imported by its own path, `@lucide/svelte/icons/<name>`: importing from `@lucide/svelte` makes the dev server and the type check read every icon.
- **C92** (Meep): Motion that runs alongside daisyUI's uses `ease-[ease-out]`: Tailwind's `ease-out` is a different curve from the `ease-out` of CSS.

## The server and the scripts

[[Server](../../../docs/ARCHITECTURE.md#server) in ARCHITECTURE.md, [Scripts](../../../docs/CODE.md#scripts) in CODE.md.]

- **C75** (Meep): Each script has the form that CODE.md asks. `run-directly.test.ts` checks only that it starts, refuses an unknown flag with a usage that names the script, and holds no `node` or `npm run` command for something that doesn't exist.
- **C74** (Meep): Each `sql` template does what Drizzle's functions can't, and what it does can be told without running it, from its name or a comment.
