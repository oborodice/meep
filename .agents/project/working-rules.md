# Working rules: Meep

What holds here beyond the pages of the [working-rules](../skills/working-rules/SKILL.md) skill.

## Commits, pull requests and issues

- The pre-commit hook runs the three checks that every commit passes.
- The project's own templates are [the one for pull requests](../../.github/pull_request_template.md), the forms for [bugs](../../.github/ISSUE_TEMPLATE/bug.yml) and [proposals](../../.github/ISSUE_TEMPLATE/proposal.yml), and the one for [security flaws](../../.github/VULNERABILITY_REPORT.yml).
- On GitHub's page, the forms set the label; for a change only to documents, change the label by hand.

## The project's commands

`squash.ts` and `publish.ts` get `--check "npm run check" --check "npm run lint" --check "npm run format:check"`, each time.

[`prepare-worktree.ts`](working-rules/prepare-worktree.ts) copies `node_modules` into a new worktree, or runs `npm ci` there. Run `npm ci` in the worktree yourself when a package is missing or has another version than in `package-lock.json`.

## Language

The exceptions are in [Language](../../docs/CODE.md#language).

## Private findings

- "A running copy of the app" is any running Meep, and "what its users install" is what self-hosters install. What someone keeps in it are memos and images.
- The repository in the commands is `oborodice/meep`.
- What the maintainer does with a draft is in [Fixing a severe security flaw](../../docs/MAINTAINING.md#fixing-a-severe-security-flaw).

## Where the files of the skills go

- `<skills>` is `.agents/skills/`, and the skill of Meep's stack is in `.agents/stacks/`. Each skill is linked from `.claude/skills/`. `.agents/sides.test.ts` holds the [two sides](../skills/working-rules/where-rules-go.md#the-two-sides) apart. The scripts that [`.agents/test/sides.ts`](../test/sides.ts) lists, and what the audits' pages say of them and of the stack's tools, guides and items, belong to the stack but still stand in `.agents/skills/`: add nothing to that list.
- Meep's own commands are in `scripts/`. They import nothing of the skills, nor the skills' scripts anything of them, apart from those of `audit-sync`. Each side has the small parts that both need. A script that helps a skill but that only Meep can use is in `.agents/project/<skill>/scripts/`: it may import from any part of the project, never from a skill.
- How to run and drive the app is in [running-the-app.md](audit/running-the-app.md), beyond the skill's page of that name, and the scripts for it are in [`audit/scripts/`](audit/scripts/) here. The script that makes the GIF of README.md by using the app is there too, since `scripts/` can't import the tools for that.
- `audit-sync` stays in this project, so its scripts take what they use from `scripts/` and from `audit/scripts/` here, and nothing of the other skills, which may come to lie elsewhere.
- The audits link to `docs/` for what the project decided. Where the skill itself names nothing of Meep, its file here holds the links.
