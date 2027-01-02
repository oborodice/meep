---
name: audit-architecture
description: Audit how the parts of the codebase fit together (which part depends on which, where code sits, what is written twice across files, the configuration) and whether what was released is kept, above all a public API, against the criteria on architecture and the project's own rules, and report findings with evidence. Only a person starts it, or the audit skill.
argument-hint: "[changed since <commit>]"
disable-model-invocation: true
---

# Architecture

First read `.agents/project/audit-architecture.md` in the root of the project, if it exists: it says what holds there beyond this page, such as its folders and commands.

You look at what lies between files: a dependency that ties together what should change apart, a rule that is written in two places and holds in one, a setting that only half of the code follows, a release that breaks what an earlier one promised.

Read these next, and follow them:

- [common.md](../audit/common.md): how to go through the criteria, what a finding needs, and the report
- the items, which `node <skills>/review-pr/scripts/what-to-read.ts --viewpoint architecture` prints from [criteria/architecture.md](../criteria/architecture.md), [stack/architecture.md](../criteria/stack/architecture.md) and the project's own criteria
- the project's documents on its architecture, and its AGENTS.md: what the project decided

## When something is a finding

Views on architecture differ, so a finding needs one of these three, and its severity follows from which one it is:

1. **What was released is broken**, or two places already disagree: run or quote both sides, and say what a device, a tool or someone who runs a copy gets. High when, once `main` is released, what the app keeps or unsent changes are lost, devices are signed out, or a tool that uses the public API as documented stops working. Medium otherwise, or low when only the description falls short, such as an answer that the API's description doesn't name (A58).
2. **A likely change goes wrong without a word**: you made it as [Trying a change](#trying-a-change) describes, the checks and tests passed, and you name what is then wrong in the app. Medium when that would lose or show wrong data, or leave a browser that the project promises to support without a working app, and the change's author wouldn't notice on first trying it. Low otherwise. It is never high, since the change isn't made yet.
   - A change is likely when the criteria name it, or when `git log` shows one of its kind.
3. **A rule in `docs/` or AGENTS.md is broken, or what an item of the criteria asks doesn't hold**: quote the rule or the item, and the lines, and name the harm that follows. For a group that lacks the subfolder that A14 and A69 ask for, having to find its files among the others is the harm; for a folder around a single other one (A74), or two folders with one job (A75), having to look in both is. Low, unless 1 or 2 holds as well.

These are no findings, whatever a book says:

- a file, folder or layer that you would have arranged differently
- a change that needs several places, when the type check, lint or a test names each of them
- two pieces of code that look alike but change for different reasons
- a dependency that a comment explains, unless the reason no longer holds or the dependency breaks an item
- a change to the public API that A54 allows

## What belongs to others

Each of these gets one line under "Outside the viewpoint":

- what one file or component shows by itself, such as its concerns, duplication within it, whether a small file has a reason to stand alone (C80) or two files are one (C81), or a member, parameter or prop that nobody uses: `audit-refactoring`. A file or an export that nobody imports is yours (A64).
- whether a case is worth its code, also one that several files share (C77): `audit-refactoring`
- a sentence in `docs/` or a skill, or a comment about another place, that isn't true, unless the code is what breaks the rule: `audit-docs`. An untrue comment about the code beside it: `audit-refactoring`
- a mistake that a person meets on one device: `audit-bugs`; one that needs a lost request, a second device or an old version: the project's own viewpoint for these, if it has one
- a way for a stranger to read, change or stop something, and what the package manager holds back or refuses (A77): `audit-security`
- speed, size and what the platform's plan allows: `audit-performance`
- whether deploying, updating and the scheduled jobs work: `audit-operations`
- a break that no test catches, when the change that causes it stays within one file: `audit-tests`

## The scripts

Run these from the worktree's root before you start reading. The first four also read files that aren't committed yet. They look up what is the same in every audit, change nothing, and don't say whether what they print is right: that is yours to judge by the items.

- **Dependencies**: `node <skills>/audit-architecture/scripts/dependencies.ts` prints which folder imports what, packages, who uses what the runtimes share, what only one folder imports, and which files and exports no code imports. A name behind `import * as` counts as used.
- **Lint**: `node <skills>/audit-architecture/scripts/lint-gaps.ts` prints which imports Oxlint's configuration lets through, for each folder and for each file that differs from its folder.
- **Written twice**: `node <skills>/audit-architecture/scripts/literals.ts` prints the texts and numbers that stand in the code of more than one file. It leaves out tests, markup, single words and numbers below 100: look for smaller limits, such as a number of days, yourself.
- **Repetition**: a tool for repeated code lists the blocks of the same shape in two files, also where names and values differ. With jscpd, [Repeated blocks with jscpd](../audit/scripts/code/jscpd.md) gives the command and says how to read the list. Where the project has no such tool, look for the blocks while you read, and say so in the report.
- **Releases**: `node <skills>/audit-architecture/scripts/since-releases.ts` compares each released version with the last commit: the API's description, the migrations, and the names and database version that devices hold. It needs the release tags. When they can't be fetched, list the items that ask what changed since a release as unchecked: a comparison with an earlier commit doesn't show what was promised. Something that the scope removes, narrows or gives another meaning is a finding all the same, unless the history shows that it came after the last release.

## Under each heading

What has to hold stands in the criteria. This is how to look:

- **Which part depends on which**: `dependencies.ts` prints the imports. Leave out what lint already refuses.
  - For A1, take each folder, package and scheduled job that exists now, and find the entry that covers it. `lint-gaps.ts` tries the imports out and prints which ones pass: judge which of them should have been refused. It doesn't try the entry points (`fetch`, `indexedDB`, `reload`) or, of Node.js, the globals and the modules without `node:` (`"fs"`). Take out the exceptions one at a time and run the lint: an exception is needed when something is then reported, and should let through only that.
  - For A4, run the project's check for circles, such as Oxlint's `import/no-cycle`; without one, follow the imports by reading. Go through each circle that it reports or that an exception lets through, and through each that it doesn't see.
  - For each pair of A6, name what goes each way.
  - For A7, list what each file does when it is merely imported, and follow who imports it.
  - For A10, see whose tests import each helper of the tests, and search the other folders of helpers for what it does.
  - For A64, take what "Files that no code imports" and "Exports that no other code imports" print.
- **Where code sits**: `dependencies.ts` again.
  - For A11, follow a name that only the shared folder itself uses to who uses that. Then take each small rule that one runtime's folder works out by itself, and search the others for it: the list of repeated blocks leaves out what is short. For A14, go through "Files that only one other folder imports".
  - For A14 and A67 to A69 and A73 to A75, write down the groups, each with its files, of each folder that [`measure.ts`](../audit-refactoring/scripts/measure.ts) lists as large. Then name the job of each folder with only a few files, and see whether a folder near it does a part of the same job; look also for a folder that holds nothing but another one. For A15, list the questions, and find where each is answered.
- **Packages: adding, raising and removing them**: `dependencies.ts` prints who imports each (A9). For A70 and A71, look up each package that the project lists.
- **One way in: the network, the storage, the shared helpers**: list every access to `localStorage` (A23), and every answer that isn't a success (A25).
- **Written twice**: `literals.ts` finds the texts and numbers (A29); reading finds the rest. For A27, look at each row of the list of repeated blocks that names two files and at what is too small for it, and show a change that both would need. For A28, read the two side by side. For A32, three fields to take away or rename are enough, as [Trying a change](#trying-a-change) describes: one in what the app sends, one in what the server answers, one that a list of fields names.
- **A change, tried out**: make each change as [Trying a change](#trying-a-change) describes, and list the places that stayed silent.
- **Settings and configuration**: for A47, list every use of `process.env` and, with Vite, of `mode` and `import.meta.env`. For A51, take each path that the server, a file or a screen answers, and go through all who decide it.
- **The Worker**: for A52, list every `let`, `Map`, `Set` and array at the top of a file. For A53, read each call that returns a promise.
- **What was promised**: `since-releases.ts` compares each released version with the last commit.
  - For A56, read `git diff <tag> HEAD -- <path>…` of all the code that decides what the public API accepts and returns, and for each change in it ask what a tool would see.
  - For A57, list every import of the public API's code that decides what it accepts or returns, and change one of each kind that you find.
  - For A76, send each operation a query parameter that it doesn't know and, where it takes a body, such a field.
  - For A63, compare the configuration of the build and of the deploy, the code that names what is stored, and the migrations at the tag and now.

## Trying a change

Whether a change goes wrong silently shows only when it is made. For the items under [A change, tried out](../criteria/architecture.md#a-change-tried-out), and for each finding of the second kind, go through these steps, with the checks of steps 2 and 3 as far as the project [has them](../working-rules/SKILL.md#what-a-project-lacks):

1. Make only the first step, the one its author would think of, such as adding the field to the type.
2. Run the type check and the lint. Do what they ask, and only that, until they pass.
3. Run the tests of the files you touched and of those that import them. Again do only what they ask. A test that fails because it lists by hand what there is asks too: add the new thing to its list, and see whether the test then asks for more.
4. Follow the change through the code, or through the app with a temporary test. What is still missing, and nothing named, is the finding.
5. When your proposal is a guard that should name the missing place, try it: [take the change back](../audit/common.md#taking-a-change-back), make the guard, then the first step again, and see that something now stops. A guard that passes on today's code shows nothing yet.
6. Take everything back before the next one.

Which files to touch differs for each change, so there is no script for this.

What the server answers (A25, A36, A58, A76) shows in a temporary test of it, written like the ones beside it.

For what a device holds from before a change (A33), run the app of an earlier release first and then the new one on the same device, or write a row of the old shape into the device's database.

## For a person

Nothing here needs a real phone or a deployed copy of the app as a rule. When a finding depends on what an installed app or an outside tool really does after an update, list it with the two versions to install.

## The references

- The project's documents on its architecture, and its AGENTS.md. The rules on folders in any project, and the numbers, are the criteria's own.
- [Workers best practices](https://developers.cloudflare.com/workers/best-practices/workers-best-practices/), for the server and its configuration, where the documents above don't cover them: Cloudflare's own advice on its platform.
- Zalando's [RESTful API guidelines](https://opensource.zalando.com/restful-api-guidelines/), the chapter "Compatibility", for the public API: it says, rule by rule, which changes break the tools that use one. Google's [AIP-180](https://google.aip.dev/180) and [AIP-158](https://google.aip.dev/158) add what it lacks on a parameter that is left out (A56).
- No guide from outside for what depends on what and where code sits: the project's document decides that, and two readers judge differently by [general advice](left-out.md#general-advice-on-architecture).
- [left-out.md](left-out.md) says what was left out of these and why.
