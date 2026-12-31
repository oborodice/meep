# Refactoring: Meep

## Repetition

- **C28** (Meep): Nothing that [App size](../../../docs/CODE.md#app-size) rules out is there: no list kept by hand, no code that relies on a tool's internals.

## Names

- **C36** (Meep): A number without a name isn't one that `shared/time.ts` holds already. A limit, a time or a size rests on what [Comments](../../../docs/CODE.md#comments) asks. Where that is a measurement or a guideline, its comment or the commit that set it names it.

## Comments

- **C44** (Meep): No Japanese comment repeats the English text that goes into `openapi.yml`.
- **C45** (Meep): Look also for what [Comments](../../../docs/CODE.md#comments) and [Where text goes](../../../docs/REVIEWING.md#where-text-goes) keep out: the name of a class, and a file that isn't in the repository.

## Form

[[Language](../../../docs/CODE.md#language) in CODE.md.]

- **C78** (Meep): Comments and messages keep to "Language".

## Types

- **C47** (Meep): A `!` on an element taken by its number or key, in what ships, stands only where [Conventions](../../../docs/CODE.md#conventions) allows it, which also says when it needs a comment.
- **C54** (Meep): IndexedDB has no schema of its own: `MeepDB` in `shared/db/schema.ts` stores the types of `shared/` as they are. A field added to one of those stops the type check at every list that names its fields.

## The Worker and the scripts

- **C75** (Meep): Each script has the form that CODE.md asks. `run-directly.test.ts` checks only that it starts, refuses an unknown flag with a usage that names the script, and holds no `node` or `npm run` command for something that doesn't exist.
