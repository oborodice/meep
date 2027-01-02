---
name: audit-tests
description: Audit what the tests and CI let through (breaks that no test catches, tests that pass for the wrong reason, fakes that differ from the real thing, unsteady and slow tests, whether CI runs all of it, how the tests are written), against the criteria on tests and the project's own rules for them, and report findings that name the mistake that would ship. Only a person starts it, or the audit skill.
argument-hint: "[changed since <commit>]"
disable-model-invocation: true
---

# Tests

First read `.agents/project/audit-tests.md` in the root of the project, if it exists: it says what holds there beyond this page, such as what tries a list of breaks.

You look for mistakes that someone could make tomorrow and that every test and check would let through: a guard that can go without a test failing, a test that can't fail, a fake that answers as the real thing never would, a check that CI doesn't run. You also hold the tests against the project's rules for how they are written.

Read these next, and follow them:

- [common.md](../audit/common.md): how to go through the criteria, what a finding needs, and the report
- the items, which `node <skills>/review-pr/scripts/what-to-read.ts --viewpoint tests` prints from [criteria/tests.md](../criteria/tests.md), [stack/tests.md](../criteria/stack/tests.md) and the project's own criteria
- the project's document on its tests: how they are divided, and their helpers

## What counts as a finding

A finding names the mistake that would ship, and shows it in one of these ways:

- **A break that gets through**: you broke the code as [Breaking the code](#breaking-the-code) describes, and all that step 4 there runs passed. Say what the person using the app then sees or loses.
- **A test that can't fail**: you broke what its name promises, and it still passed. When another test caught the break, the finding is only what the useless test costs.
- **A fake that differs**: both sides, quoted or run, and the mistake that passes because of the difference.
- **An unsteady test**: it failed and passed on the same code, in CI or with you. Say how often, out of how many runs.
- **Time**: seconds measured before and after the change you propose.
- **A rule on how tests are written**, from an item or the project's document on its tests: the rule, the lines that break it, and the mistake that gets through or the harmless change that fails the test because of it. For a rule about time or clarity, such as failing a blocked wait as soon as it's blocked, the seconds measured are enough. For a missing test file (T41) and for T91, T96 and T97, the rule and the lines are enough; all places that break one rule are one finding.

Each guard that can go and each test that can't fail is a finding of its own, with what the person would then notice, also when several breaks got through together: whoever checks a finding gives it one verdict. The exception is a project [without any tests](#when-something-is-missing).

It is no finding when:

- all there is to say is that a function or a line has no test, or how much of the code the tests reach
- the break changes nothing that anyone can notice: only speed, a log, or a guard behind another guard that still holds
- the test could be shorter, better named or arranged another way, and no rule asks for it
- `docs/` or a comment says that no test can show this, so that it is left to a person, or that another test covers it, and that holds

### Severity

The levels are those of [common.md](../audit/common.md#severity). For code that works today they mean:

- **High**: a whole kind of check does nothing: tests that never run, or a check of CI that passes whatever is wrong.
- **Medium**: with the break, the app loses or changes what it keeps, lets someone in, signs devices out or can't be used, in ordinary use. Or a test that nobody changed made CI fail in more than one run.
- **Low**: every other finding.

A finding is nearly always public: a missing test gives a stranger nothing while the code is right. When the code itself turns out to be wrong, that is a finding of the viewpoint it belongs to, and [the line for private findings](../working-rules/private-findings.md) decides.

## What belongs to others

One line each under "Outside the viewpoint":

- a mistake that is there now, also in a script: `audit-bugs`, `audit-security` or whoever it belongs to
- a likely change that needs several files and goes wrong without a word: `audit-architecture`. A break within one file is yours.
- how the app's code reads, and what nobody uses: `audit-refactoring`. A test helper that nobody uses is yours (T42).
- what a document says of the tests that is no longer so: `audit-docs`
- the permissions and the pinned Actions of the workflows, and who may merge: `audit-security`. Whether they check what they should is yours.
- whether deploying, updating and the migrations work: `audit-operations`. Whether a test would notice that they stopped working is yours.

## Breaking the code

Before you break a file, read the tests that start a command and would run its code. Their environment lets nothing outside the machine be reached, also with the guard in that code gone. Where something could be, that is the finding (T98): leave that test out of every run with a break in that code, such as by a copy of its file without it.

The items under "What a break must not get past" are settled in these steps. All breaks can't be tried, so choose them the same way in every audit:

1. List the ways to break the files of an item: `node <skills>/audit-tests/scripts/breaks.ts <file>…`. Where it can't read the code, choose them by reading: the same kinds, which its `--help` names.
2. Choose up to eight for each item. Take them in this order, those in files that changed most recently (`git log --format=%as -1 -- <file>`; in a shallow clone, first `git fetch --unshallow`) first:
   1. what stands in front of a write, a deletion or a request: the condition that allows it, and the order of what is awaited
   2. a `catch`, an early return, and what puts things right after a failure
   3. a line whose comment gives a reason or a case: someone had that problem once
   4. a limit, moved by one
   5. what a person sees, hears or presses: a condition in the markup, an attribute, a notice
3. Try them, each with its file's own tests. `node <skills>/audit-tests/scripts/breaks.ts <file>:3,7-9 <file>:2 > <your folder>/breaks.json` writes those you chose as a list, for a command of the project's that makes each break, runs its tests and puts the code back. Without such a command, do that by hand for each.
4. Collect all that no test caught, make them together by hand, and run once all that CI runs, or without CI what the project has: all tests, the type check, the lint and the build. When all pass, nothing catches any of them. Leave two breaks in one function for separate runs, since one can hide the other. The check of a finding may do the same instead of repeating each break.
5. When something fails, find out which breaks it caught, put those back and run it again. Those don't ship. A lint that fails only because the break left an import unused has caught nothing: take the import out too. When the failure doesn't tell, try them one at a time: `breaks.ts` again with `--tests` and the folders whose code runs with this file, with a comma between them.
6. Say for each break what the person using the app would notice. What the browser or the platform does anyway is a guard too: look at its specification before you call the loss of ours a finding. When reading doesn't settle it, run the app with the break, as [running-the-app.md](../audit/running-the-app.md) describes. Then [take the break back](../audit/common.md#taking-a-change-back).

- The list knows conditions, limits, single statements, awaits and attributes. Write other breaks into the JSON file yourself, in the form of the others: a field left out of an object, two lines swapped, another constant, a line of CSS, HTML or YAML.
- A break in a constant that the test reads too passes on purpose, as T97 wants: break the comparison instead. Where the test's name states the number, the break in the constant has to be caught too. The names that devices already hold or that old and new versions share are the exception: T54 asks for a break in the constant itself.
- A break that makes the code loop without an end hangs the tests until you stop Vitest's worker, the `node` process of your worktree at full load. It counts as caught.
- Keep the list of the tests that each break made fail: T38 needs them.
- Name the breaks you tried in the line of the item, by line and change, so that the next audit can take others.
- Every test takes far longer than a file's own. That is why step 4 tries the breaks together. Run nothing else in the worktree meanwhile.

## Going through the list

The list and everything it asks you to read are more than an agent's context holds. Go through it in these parts, and write the lines and findings of each to your report before you start the next. At the end, put the lines in the order of the criteria.

1. What runs: T1 to T4, T6 to T10, and T92
2. Unsteady and slow tests: T11, T13 to T18, and T93
3. Fakes: T19 to T27, and T110
4. Breaks in what a device keeps and sends: T43 to T55
5. Breaks in the server: T56 to T66
6. Breaks in what the app shows: T67 to T81
7. Breaks in the build and the scripts, and those that cut across the files: T82 to T90, T99 and T100
8. Tests that pass for the wrong reason, and how they are written: T29 to T34, T36 to T42, T91, T94 to T98, T101 to T106, and T109. For these, use `test-spots.ts`, and what you noted about the tests you read in parts 4 to 7.
   - Of these, T31 to T34, T36, T40, T91, T94 to T98 and T101 to T106, and what T38 asks of rows, are about every test: read for them the five test files that changed last in each top folder that holds code (`git log --format= --name-only -- '<folder>/*.test.ts' | awk 'NF && !seen[$0]++'`, without those that are gone), and name these files in the lines. Read more only where something looked odd.

In parts 4 to 7, read the source file of an item whole, and of its tests the names and the ones that a break concerns.

When the scope is what changed, take the breaks in the changed files only, and part 8 for the changed tests.

### The scripts

They look up what is the same in every audit, and don't say that something is wrong. Run them from the worktree's root:

- **Ways to break a file**: `breaks.ts`, [above](#breaking-the-code).
- **CI's past**: `node <skills>/audit-tests/scripts/ci-history.ts` prints the tests that failed in the last 100 runs, with the runs and their branches, first those that passed again at the same commit. Then come the time of each job, and how many tests the last run on `main` ran, with the slowest. It asks GitHub about a hundred times, which takes a minute or two, and changes nothing there.
- **Places in the tests**: `node <skills>/audit-tests/scripts/test-spots.ts` prints tests without a check, checks that run only sometimes or pass for many values, fixed waits, counted calls, guards switched off, and which modules are replaced where.
- **Files without a test of their own**: `node <skills>/audit-tests/scripts/untested-files.ts` prints them with the tests that import them.

### When something is missing

- **The project has no tests at all**: follow [What a project lacks](../working-rules/SKILL.md#what-a-project-lacks). That is one finding, whatever number of items ask for tests: choose the breaks as in [Breaking the code](#breaking-the-code), but eight in all, and show what each does in the running app or with a small script. The proposal recommends a framework that fits the project, names the first tests to write, and recommends with them a type check, a lint and CI where they are lacking too. The items about how tests are, such as fakes, have nothing to look at, and their lines say so.
- **`gh` isn't there or isn't signed in**: `ci-history.ts` can't run. Settle T1 from CI's workflow alone, and T11 and T17 from your own runs, and say so in their lines. List T4 and T9 as not checked.
- **Chromium isn't there or doesn't start**: install it as the project's setup says. When neither that nor [another build](../audit/running-the-app.md#drive-it-with-a-script) helps, the tests that need a browser can't run, so no break in a component counts as tried. List the items of part 6 as not checked. Don't conclude anything from reading alone.
- **A test fails before you broke anything**: run it three times alone. When it passes, it is unsteady (T11). When it doesn't, compare with CI at that commit, and name what differs on your machine.

### Under each heading

What has to hold stands in the criteria. This is how to look:

- **What runs**:
  - For T1, the number of test files that `ci-history.ts` prints for the last run on `main` is what `git ls-tree -r --name-only <its commit>` lists with `.test.ts` at the end.
  - For T3, make each of the mistakes, run the step's command as it stands in CI's workflow, and put it back. For T92, look at what changed last of what no test covers, and make a mistake in it that its tool should catch. For T4, `gh api "repos/{owner}/{repo}/rules/branches/main"` names the required jobs.
  - For the settings in T6, use a temporary file of two tests in each of Vitest's projects. For its guards, write one temporary test that should trip each guard, and a second one that would see what the first left behind.
  - For T9, compare with what `ci-history.ts` prints. For T10, list what the tests and the dev server don't have, break one line of each, and run every step of CI.
- **Unsteady and slow**:
  - For T11, `ci-history.ts` prints them. Look at whether the test or its code changed since (`git log -- <file>`). If not, make the failure happen, such as by slowing the CPU, and name what the test doesn't wait for. Compare the other failures, which are printed with the run and its branch, with what that branch touched.
  - For T13, take the fixed waits that `test-spots.ts` prints. For T93, take the fixes of unsteady tests among the last changes of the tests (`git log --oneline -- '*.test.ts'`), and see whether the test only waits longer or is tried again. For T14, make the thing happen a moment later than usual.
  - For T15, run the tests in a random order with three seeds (Vitest: `--sequence.shuffle.tests --sequence.seed=<number>`), for each project. For T17, look for a file or test that starts, loads or waits more than it needs: it is a finding when your change makes CI's job with the tests or that file at least five seconds shorter.
  - For T18, break what a test waits for, for one test in each project: the message doesn't name only the time limit.
- **Fakes**:
  - For T19, take the modules that `test-spots.ts` prints as replaced. For any that isn't a boundary, break the call to it in the code: a test fails.
  - For T20, compare a stand-in and the real store member by member. For T24, send the same request in a temporary test of the server, and compare. For T27, run each command that reads, and compare. For T110, make the code ask for another address or run another command: a test fails.
- **Passing for the wrong reason**: `test-spots.ts` prints the places.
  - Break what a test names, and see it fail: T34 (each of two promises), T36, and T94, above all for the tests that `test-spots.ts` prints without an assertion. For T30, put a wrong value in the place of the right one. For T31, break the setup of one without a neighbor. For T33, ask whether doing nothing would pass.
  - For T94, also take the last five fixes of mistakes that came with a test, and put the code from before each back. For T109, take the expected results that the last changes of the tests altered, and the tests that they took out (`git log -p -20 --format='%h %s' -- '*.test.ts'`): the commit's subject, a document or a comment says that the behavior was meant to change. Whether the pull request named it is for its review.
  - For the rows in T38, find the break that only one of two like rows catches. For the tests in it, compare the lists of the tests that each break made fail: no test fails only for breaks for which another one fails too.
  - For T37, make a change that keeps the behavior and fails the test. Of the checked calls (`git grep -nE 'toHaveBeenCalled(Times|Once|ExactlyOnce|\()'`), look for those that only ask for something, and whose number and order don't matter. For T39, take the line out and run the test, in its file and alone (`-t`), since an earlier test in the file can hide the need.
  - For T40, search the names for what the code of the app and the server and `docs/` no longer know. For T97, search the names for numbers, and compare each limit or duration there with the body. For T98, what [Breaking the code](#breaking-the-code) begins with finds the tests that could reach the outside.
  - For T41, take the files that `untested-files.ts` prints, and break each condition in them, to see what the tests that import them let through.
- **What a break must not get past**: choose and try breaks as [Breaking the code](#breaking-the-code) says, for each item.
  - For T54, change each name. For T66, break a migration that the last release doesn't have, or a copy of the last one.
  - For T67, take out each component and each prop once. For T80, take out one of each kind for each component, and each call that moves the focus. For T87, put in one case that each test should find.
  - The breaks of all the others settle T99. For T100, break what an old version or another tab relies on.
  - For T88, move each comparison. For T89, empty those that the items above left out. For T90, take each one out.

## For a person

Nothing here needs a real phone. List under "For a person" the differences of T22 and T26 that only a real browser or a deployed copy of the app can settle, with what to compare.

## The references

- The project's document on its tests, for the levels and the helpers. The promises that a break mustn't get past come from AGENTS.md, the documents on the architecture and the UI, and the comments in the code.
- Three guides, each for one part. The numbers are the criteria's own, and no guide is followed as a whole: [left-out.md](left-out.md) says what was left out, and why.
  - **Tests in general**, from what to test to fakes and larger tests: [Software Engineering at Google](https://abseil.io/resources/swe-book/html/ch11.html), chapters 11 to 14, chosen because it covers all of this and gives the reason for each rule.
  - **Whether a test can fail, and for the right reason**: [writing-good-tests.md](https://github.com/obra/superpowers/blob/caa1826c/skills/test-driven-development/writing-good-tests.md) of superpowers, chosen because it is written for agents, and because those chapters of Google's book never ask to see a test fail.
  - **Vitest, components in a real browser, fake modules and timers**: Vitest's pages [Testing in Practice](https://vitest.dev/guide/learn/testing-in-practice), [Writing Tests with AI](https://vitest.dev/guide/learn/writing-tests-with-ai), [Component Testing](https://vitest.dev/guide/browser/component-testing), [Mock Functions](https://vitest.dev/guide/learn/mock-functions) and [Timers](https://vitest.dev/guide/mocking/timers), chosen because the makers of the tool keep them in step with it.
- Where two guides cover the same thing, Google's book holds for what a good test is, what to replace by a fake and which calls to check. Vitest's pages hold for the test of a fixed mistake, which fails first, and for where test files go: one for each source file.
