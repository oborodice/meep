# Refactoring: Meep

What holds here beyond the [audit-refactoring](../skills/audit-refactoring/SKILL.md) skill, by its headings. Meep's own criteria are in [criteria/refactoring.md](criteria/refactoring.md), and what was left out is in [left-out.md](audit-refactoring/left-out.md). The project's rules for code, on the language, conventions and scripts, are in [CODE.md](../../docs/CODE.md). The type check is `npm run check`, and the lint `npm run lint`.

## What you cover

- The code is in `src/`, `sw/`, `worker/`, `shared/`, `vite/`, `scripts/`, `.agents/skills/*/scripts/`, `.agents/project/*/scripts/` and the configuration in TypeScript. The lint's configuration is `.oxlintrc.json`.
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
6. `.agents/skills/*/scripts/` and `.agents/project/*/scripts/`

### Under each heading

- **Repetition**: for C28, the helpers are in `shared/`, `src/lib/`, `scripts/` and, for the skills, `.agents/skills/working-rules/scripts/`. For C29, the words to search the comments for are 同じ, そろえる, 合わせる and 変えたら.
- **Types**: for C54, the types that the device's database stores are in `MeepDB`.
