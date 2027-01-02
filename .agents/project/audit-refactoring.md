# Refactoring: Meep

What holds here beyond the [audit-refactoring](../skills/audit-refactoring/SKILL.md) skill, by its headings. Meep's own criteria are in [criteria/refactoring.md](criteria/refactoring.md), and what was left out is in [left-out.md](audit-refactoring/left-out.md). The project's rules for code, on the language, conventions and scripts, are in [CODE.md](../../docs/CODE.md). The type check is `npm run check`, and the lint `npm run lint`.

## What you cover

- The code is in `src/`, `sw/`, `worker/`, `shared/`, `vite/`, `scripts/`, `.agents/skills/*/scripts/`, `.agents/stacks/*/scripts/`, `.agents/project/` and the configuration in TypeScript. Oxlint's configuration is `.oxlintrc.json`.
- Code that does something wrong when a request fails, or with another tab or another device, belongs to `audit-sync`.

### Code that isn't worth keeping

The browsers that the project promises are those in [Requirements](../../docs/INSTALL.md#requirements).

## Going through the code

The parts are these:

1. `src/lib/memos/`
2. the rest of `src/`
3. `worker/`
4. `shared/` and `sw/`
5. `scripts/`, `vite/` and the configuration
6. `.agents/skills/*/scripts/`, `.agents/stacks/*/scripts/` and `.agents/project/`

### Under each heading

- **Repetition**: for C28, the helpers are in `shared/`, `src/lib/`, `scripts/` and, for the skills, `.agents/skills/working-rules/scripts/`. The copies in `.agents/stacks/` are [meant](../skills/working-rules/where-rules-go.md#the-two-sides). For C29, the words to search the comments for are 同じ, そろえる, 合わせる and 変えたら.
- **Types**: for C54, add a field to a Zod schema, to a Drizzle table and to a type that the device's database stores (`MeepDB`), and see what stops.
- **Components**: `git grep` finds most of what C90 to C92 ask for. A finding of theirs is written as one of C78 is: the rule and the lines are enough, and it counts also when the neighboring files do it the same way.
