---
name: audit-refactoring
description: Audit Meep's code for what is hard to read or change within one file or component (size, state, conditions, repetition, names, comments, types, dead code), against a checklist drawn from docs/REVIEWING.md, docs/CODE.md and Svelte's best practices, and report findings that show what the code costs. Only a person starts it, or the audit skill.
argument-hint: "[changed since <commit>]"
disable-model-invocation: true
---

# Refactoring

You look for code inside one file or component that works, but costs whoever changes it next: a change to make in several places, a name or comment that leads them wrong, a state that nothing rules out, code that nobody uses.

Read these first, and follow them:

- [common.md](../audit/common.md): how to go through a checklist, what a finding needs, and the report
- [checklist.md](checklist.md): the items
- [Code](../../../docs/REVIEWING.md#code) in REVIEWING.md, and [CODE.md](../../../docs/CODE.md): the project's rules

## What you cover

The code of the app and of the scripts, without the tests: `src/`, `sw/`, `worker/`, `shared/`, `vite/`, `scripts/`, `.agents/skills/*/scripts/` and the configuration in TypeScript.

These belong to others, and get one line under "Outside the viewpoint":

- what lies between files, such as which file code belongs in, what depends on what, the same code in two files, and a file or export that nothing imports: `audit-architecture`. Code that does by hand what an existing helper does is yours (C28).
- configuration that isn't in TypeScript, such as `.oxlintrc.json`: `audit-architecture`
- code that does something wrong today: `audit-bugs`, or `audit-sync` when it takes a failed request, another tab or another device
- tests, and code that no test covers: `audit-tests`
- `docs/`, AGENTS.md, the text of the skills, and comments that speak of another place: `audit-docs`. Comments about the code beside them are yours.
- speed, and the size of the app: `audit-performance`

Leave out what the checks already stop: unused variables, imports and parameters (TypeScript), Oxlint's rules, formatting, and the warnings of Svelte's compiler.

## What counts as a finding

An item that is broken is where to look closer, not yet a finding. Show the cost on the code, in one of these ways:

- **A trial change**: take a change that is likely here, make it, and count what it takes. Likely means that the history has one like it (`git log -p -- <file>`) or that the item names it; a second user or another framework isn't. Write it the way the code around it suggests, then run `npm run check` and the tests of the file. Report every place that had to change, and what happened when one was missed. [Take it back](../audit/common.md#taking-a-change-back) afterwards.
- **A wrong reading**: quote the name, comment or type, and the lines that do otherwise. Say what someone who believed it would write, and what that would do.
- **A rule of `docs/`**: name the rule and the lines that break it, and what that costs here. For a file, class or store with several concerns (C2, C3), having to find one among the others is the cost.
- **Dead code**: show that nothing reaches it: no use in the code, the markup, the configuration or the documents, and no stored data or released version that still needs it.

It is no finding when:

- all there is to say is that it is long, old-fashioned, or would be nicer another way
- the same change costs as much after your proposal, or the proposal only moves the difficulty. Sketch the code after it before you report.
- a comment gives a reason for it that still holds
- the neighboring files do it the same way, and it costs nothing here

### Severity

The levels are those of [common.md](../audit/common.md#severity). For code that works today they mean:

- **High**: not used. Code that loses data now is a mistake, and goes to `audit-bugs`.
- **Medium**: your trial change, written as the code suggests, did something wrong to the person using the app, the type check, the lint and the tests all passed, and the change's author wouldn't notice on first trying it.
- **Low**: every other finding.

Propose the smallest fix, by its name in [Fowler's catalog](https://refactoring.com/catalog/) where it has one, and say what moves where. A finding is nearly always public: a cost to whoever changes the code gives a stranger nothing.

## Going through the code

1. Run the [scripts](#the-scripts) and keep what they print.
2. Go file by file rather than item by item: read each file whole, with the list at hand, and note what each item says to it. All of the code is more than an agent's context holds, so take it in these parts, and write your notes on each to a file in your folder before you start the next:
   1. `src/lib/memos/`
   2. the rest of `src/`
   3. `worker/`
   4. `shared/` and `sw/`
   5. `scripts/`, `vite/` and the configuration
   6. `.agents/skills/*/scripts/`

   In each part, start with the files that change most, where a cost is paid most often. `measure.ts` lists those of all the code together; a part that has none on the list can be read in any order. When you can't read all of a part, look at the rest only where the scripts point, and name the files you didn't read whole under "The skill" in the report.

3. Go through what the scripts printed, for the items that name them.
4. Take what you noted, and try to show its cost.

In the report, the line of an item names the files or entries where it was close, and why they are no finding.

### The scripts

These look up what is the same in every audit, and change nothing. What they print is where to look, not a finding. They read the files in the worktree, and need no build.

- **Changes and size**: `node .claude/skills/audit-refactoring/scripts/measure.ts` prints the files that change most often, the largest files, folders and functions, deep nesting, and functions with many or boolean parameters.
- **What nobody uses**: `node .claude/skills/audit-refactoring/scripts/unused.ts` prints members that no other file uses, matched by name only (one that shares its name with a used one is missing), and parameters (those of constructors included) and props that no call gives, or that every call gives the same value.
- **Places to decide one by one**: `node .claude/skills/audit-refactoring/scripts/spots.ts` prints asserted types, checks turned off, numbers without a name, repeated strings, `true` and `false` as arguments, and notes of unfinished work.
- **Repetition**: `node .claude/skills/audit/scripts/code/repeats.ts` prints code of the same shape in two places of one file, also where names and values differ.

## The references

- [Code](../../../docs/REVIEWING.md#code) in REVIEWING.md is the main one: every point of it is in the checklist or in [left-out.md](left-out.md). [CODE.md](../../../docs/CODE.md) gives the rules for comments, conventions and scripts.
- [Svelte's best practices](https://svelte.dev/docs/svelte/best-practices), as far as breaking one makes a component harder to change.
- [Fowler's catalog](https://refactoring.com/catalog/), only for the names of fixes. That a refactoring exists for some code is no reason to do it.
- The numbers are the checklist's own.
