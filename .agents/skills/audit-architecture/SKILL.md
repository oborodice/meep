---
name: audit-architecture
description: Audit how the parts of Meep's codebase fit together (which part depends on which, where code sits, what is written twice across files, the configuration) and whether what was released is kept, above all /api/v1, against criteria from docs/ARCHITECTURE.md and the hard rules, and report findings with evidence. Only a person starts it, or the audit skill.
argument-hint: "[changed since <commit>]"
disable-model-invocation: true
---

# Architecture

You look at what lies between files: a dependency that ties together what should change apart, a rule that is written in two places and holds in one, a setting that only half of the code follows, a release that breaks what an earlier one promised.

Read these first, and follow them:

- [common.md](../audit/common.md): how to go through the criteria, what a finding needs, and the report
- [criteria/architecture.md](../../criteria/architecture.md): the items
- [ARCHITECTURE.md](../../../docs/ARCHITECTURE.md) and the [hard rules](../../../AGENTS.md#hard-rules): what the project decided

## When something is a finding

Views on architecture differ, so a finding needs one of these three, and its severity follows from which one it is:

1. **What was released is broken**, or two places already disagree: run or quote both sides, and say what a device, a tool or a self-hoster gets. High when, once `main` is released, memos or unsent changes are lost, devices are signed out, or a tool that uses `/api/v1` as documented stops working. Medium otherwise, or low when only the description falls short, such as an answer that `openapi.yml` doesn't name (A58).
2. **A likely change goes wrong without a word**: you made it as [Trying a change](#trying-a-change) describes, the checks and tests passed, and you name what is then wrong in the app. Medium when that would lose or show wrong data, or leave a browser that [Requirements](../../../docs/INSTALL.md#requirements) promises without a working app, and the change's author wouldn't notice on first trying it. Low otherwise. It is never high, since the change isn't made yet. A change is likely when the criteria name it, or when `git log` shows one of its kind.
3. **A rule in `docs/` or AGENTS.md is broken, or what an item of the criteria asks doesn't hold**: quote the rule or the item, and the lines, and name the harm that follows. For a group that lacks the subfolder that A14 asks for, having to find its files among the others is the harm. For A66, the rule and the lines are enough. Low, unless 1 or 2 holds as well.

These are no findings, whatever a book says:

- a file, folder or layer that you would have arranged differently
- a change that needs several places, when the type check, lint or a test names each of them
- two pieces of code that look alike but change for different reasons
- a dependency that a comment explains, unless the reason no longer holds

## What belongs to others

Each of these gets one line under "Outside the viewpoint":

- what one file or component shows by itself, such as duplication within it, or a member, parameter or prop that nobody uses: `audit-refactoring`. A file or an export that nobody imports is yours (A64).
- a sentence in `docs/`, a comment or a skill that isn't true, unless the code is what breaks the rule: `audit-docs`
- a mistake that a person meets on one device: `audit-bugs`; one that needs a lost request, a second device or an old version: `audit-sync`
- a way for a stranger to read, change or stop something: `audit-security`
- speed, size and what the free plan allows: `audit-performance`
- whether deploying, updating and the daily jobs work: `audit-operations`
- a break that no test catches, when the change that causes it stays within one file: `audit-tests`

## The scripts

Run these from the worktree's root before you start reading. The first four also read files that aren't committed yet. They look up what is the same in every audit, change nothing, and don't say whether what they print is right: that is yours to judge by the items.

- **Dependencies**: `node .claude/skills/audit-architecture/scripts/dependencies.ts` prints which folder imports what, circles, packages, who uses `shared/`, what only one folder imports, and which files and exports no code imports. A name behind `import * as` counts as used.
- **Lint**: `node .claude/skills/audit-architecture/scripts/lint-gaps.ts` prints which imports `.oxlintrc.json` lets through, for each folder and for each file that differs from its folder.
- **Written twice**: `node .claude/skills/audit-architecture/scripts/literals.ts` prints the texts and numbers that stand in the code of more than one file. It leaves out tests, markup, single words and numbers below 100: look for smaller limits, such as a number of days, yourself.
- **Repetition**: `node .claude/skills/audit/scripts/code/repeats.ts --across` prints code of the same shape in two files, also where names and values differ.
- **Releases**: `node .claude/skills/audit-architecture/scripts/since-releases.ts` compares each released version with the last commit: `openapi.yml`, the migrations, and the names and database version that devices hold. It needs the release tags.

## Trying a change

Whether a change goes wrong silently shows only when it is made. For the items under [A change, tried out](../../criteria/architecture.md#a-change-tried-out), and for each finding of the second kind:

1. Make only the first step, the one its author would think of, such as adding the field to the type.
2. Run `npm run check` and `npx oxlint`. Do what they ask, and only that, until they pass. `npx tsc -p worker/tsconfig.json` by itself needs the types that `npm run check` generates first (`npm run cf-typegen`).
3. Run the tests of the files you touched and of those that import them: `npx vitest run <file>…`. Again do only what they ask. A test that fails because it lists by hand what there is asks too: add the new thing to its list, and see whether the test then asks for more.
4. Follow the change through the code, or through the app with a temporary test. What is still missing, and nothing named, is the finding.
5. When your proposal is a guard that should name the missing place, try it: [take the change back](../audit/common.md#taking-a-change-back), make the guard, then the first step again, and see that something now stops. A guard that passes on today's code shows nothing yet.
6. Take everything back before the next one.

Which files to touch differs for each change, so there is no script for this. When one string stands for the change, such as a constant's value, `node scripts/break-check.ts` makes it, runs the tests and puts it back, as [Checking that a test catches a break](../../../docs/TESTING.md#checking-that-a-test-catches-a-break) describes.

What the Worker answers (A25, A36, A58) shows in a temporary test, `worker/audit-architecture.integration.test.ts`, written like the ones beside it: `npx vitest run --project worker --reporter=default worker/audit-architecture.integration.test.ts`.

For what a device holds from before a change (A33), [An old version](../audit-sync/trying-out.md#an-old-version) runs the app of an earlier release, and `putMemos` in [`contents.ts`](../audit/running-the-app.md#drive-it-with-a-script) writes a row into a device's database.

## For a person

Nothing here needs a real phone or a deployed Meep as a rule. When a finding depends on what an installed app or an outside tool really does after an update, list it with the two versions to install.

## The references

- [ARCHITECTURE.md](../../../docs/ARCHITECTURE.md), the [hard rules](../../../AGENTS.md#hard-rules), and in [REVIEWING.md](../../../docs/REVIEWING.md#code) what concerns more than one file. The numbers are the criteria's own.
- [Workers best practices](https://developers.cloudflare.com/workers/best-practices/workers-best-practices/), for what the documents above don't cover.
- [left-out.md](left-out.md) says what was left out of these and why; a second Worker, an outside service or a second user would change that.
