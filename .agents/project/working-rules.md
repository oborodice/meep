# Working rules: Meep

What holds here beyond the pages of the [working-rules](../skills/working-rules/SKILL.md) skill.

## Commits, pull requests and issues

- The pre-commit hook runs the three checks that every commit passes.
- The project's own templates are [the one for pull requests](../../.github/pull_request_template.md), the forms for [bugs](../../.github/ISSUE_TEMPLATE/bug.yml) and [proposals](../../.github/ISSUE_TEMPLATE/proposal.yml), and the one for [security flaws](../../.github/VULNERABILITY_REPORT.yml).
- Open an issue with `node scripts/open-issue.ts --label <label> <body-file> '<title>'`. On GitHub's page, the forms set the label; for a change only to documents, change the label by hand.
- Look for a problem, before an issue is opened and wherever a skill asks for it, with `node scripts/find-issues.ts '<word>' '<word>'…`, not with GitHub's search. It finds the issues and open pull requests that hold any of the words; `--help` says how to choose them.

## Language

The exceptions are in [Language](../../docs/CODE.md#language).

## Private findings

- "A running copy of the app" is any running Meep, and "what its users install" is what self-hosters install. What someone keeps in it are memos and images.
- The repository in the commands is `oborodice/meep`.
- What the maintainer does with a draft is in [Fixing a severe security flaw](../../docs/MAINTAINING.md#fixing-a-severe-security-flaw).

## Where the files of the skills go

- `<skills>` is `.agents/skills/`, and each skill is linked from `.claude/skills/`.
- How to run and drive the app is in [running-the-app.md](audit/running-the-app.md), beyond the skill's page of that name, and the scripts for it are in `audit/scripts/app/`. The script that makes the GIF of README.md by using the app is there too, since `scripts/` can't import the tools for that.
- The audits link to `docs/` for what the project decided. Where the skill itself names nothing of Meep, its file here holds the links.
