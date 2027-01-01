# Refactoring: Meep

## Names

- **C36** (Meep): A number without a name isn't one that `shared/time.ts` holds already.

## Comments

- **C44** (Meep): No Japanese comment repeats the English text that goes into `openapi.yml`.

## Form

[[Language](../../../docs/CODE.md#language) in CODE.md.]

- **C78** (Meep): Comments and messages keep to "Language".

## Types

- **C47** (Meep): A `!` on an element taken by its number or key, in what ships, stands only where [Conventions](../../../docs/CODE.md#conventions) allows it, which also says when it needs a comment.
- **C54** (Meep): IndexedDB has no schema of its own: `MeepDB` in `shared/db/schema.ts` stores the types of `shared/` as they are. A field added to one of those stops the type check at every list that names its fields.

## The Worker and the scripts

[[Server](../../../docs/ARCHITECTURE.md#server) in ARCHITECTURE.md, [Scripts](../../../docs/CODE.md#scripts) in CODE.md.]

- **C75** (Meep): Each script has the form that CODE.md asks. `run-directly.test.ts` checks only that it starts, refuses an unknown flag with a usage that names the script, and holds no `node` or `npm run` command for something that doesn't exist.
