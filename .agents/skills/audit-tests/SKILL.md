---
name: audit-tests
description: Audit what Meep's tests and CI let through (breaks that no test catches, tests that pass for the wrong reason, fakes that differ from the real thing, unsteady and slow tests, whether CI runs all of it, how the tests are written), against the criteria on tests and docs/TESTING.md, and report findings that name the mistake that would ship. Only a person starts it, or the audit skill.
argument-hint: "[changed since <commit>]"
disable-model-invocation: true
---

# Tests

You look for mistakes that someone could make tomorrow and that every test and check would let through: a guard that can go without a test failing, a test that can't fail, a fake that answers as the real thing never would, a check that CI doesn't run. You also hold the tests against the project's rules for how they are written.

Read these first, and follow them:

- [common.md](../audit/common.md): how to go through the criteria, what a finding needs, and the report
- the items, which `node .claude/skills/review-pr/scripts/what-to-read.ts --viewpoint tests` prints from [criteria/tests.md](../criteria/tests.md), [stack/tests.md](../criteria/stack/tests.md) and [project/tests.md](../../criteria/project/tests.md)
- [TESTING.md](../../../docs/TESTING.md): how the project's tests are divided, and its helpers

## What counts as a finding

A finding names the mistake that would ship, and shows it in one of these ways:

- **A break that gets through**: you broke the code as [Breaking the code](#breaking-the-code) describes, and every test, the type check and the lint passed. Say what the person using Meep then sees or loses.
- **A test that can't fail**: you broke what its name promises, and it still passed. When another test caught the break, the finding is only what the useless test costs.
- **A fake that differs**: both sides, quoted or run, and the mistake that passes because of the difference.
- **An unsteady test**: it failed and passed on the same code, in CI or with you. Say how often, out of how many runs.
- **Time**: seconds measured before and after the change you propose.
- **A rule on how tests are written**, from an item or [TESTING.md](../../../docs/TESTING.md): the rule, the lines that break it, and the mistake that gets through or the harmless change that fails the test because of it. For a rule about time or clarity, such as failing a blocked wait as soon as it's blocked, the seconds measured are enough. For a missing test file (T41) and for T91, T96 and T97, the rule and the lines are enough; all places that break one rule are one finding.

Each guard that can go and each test that can't fail is a finding of its own, with what the person would then notice, also when several breaks got through together: whoever checks a finding gives it one verdict.

It is no finding when:

- all there is to say is that a function or a line has no test, or how much of the code the tests reach
- the break changes nothing that anyone can notice: only speed, a log, or a guard behind another guard that still holds
- the test could be shorter, better named or arranged another way, and no rule asks for it
- `docs/` or a comment says that this is left to a person or to another test, and that holds

### Severity

The levels are those of [common.md](../audit/common.md#severity). For code that works today they mean:

- **High**: a whole kind of check does nothing: tests that never run, or a check of CI that passes whatever is wrong.
- **Medium**: with the break, the app loses or changes memos, lets someone in, signs devices out or can't be used, in ordinary use. Or a test that nobody changed made CI fail in more than one run.
- **Low**: every other finding.

A finding is nearly always public: a missing test gives a stranger nothing while the code is right. When the code itself turns out to be wrong, that is a finding of the viewpoint it belongs to, and [the line for private findings](../working-rules/private-findings.md) decides.

## What belongs to others

One line each under "Outside the viewpoint":

- a mistake that is there now, also in a script: `audit-bugs`, `audit-sync`, `audit-security` or whoever it belongs to
- a likely change that needs several files and goes wrong without a word: `audit-architecture`. A break within one file is yours.
- how the app's code reads, and what nobody uses: `audit-refactoring`. A test helper that nobody uses is yours (T42).
- what TESTING.md says that is no longer so: `audit-docs`
- the permissions and the pinned Actions of the workflows, and who may merge: `audit-security`. Whether they check what they should is yours.
- whether deploying, updating and the migrations work: `audit-operations`. Whether a test would notice that they stopped working is yours.

## Breaking the code

This is how the items under "What a break must not get past" are settled. All breaks can't be tried, so choose them the same way in every audit:

1. List the ways to break the files of an item: `node .claude/skills/audit-tests/scripts/breaks.ts <file>…`.
2. Choose up to eight for each item. Take them in this order, those in files that changed most recently (`git log --format=%as -1 -- <file>`) first:
   1. what stands in front of a write, a deletion or a request: the condition that allows it, and the order of what is awaited
   2. a `catch`, an early return, and what puts things right after a failure
   3. a line whose comment gives a reason or a case: someone had that problem once
   4. a limit, moved by one
   5. what a person sees, hears or presses: a condition in the markup, an attribute, a notice
3. Try them, each with its file's own tests:

   `node .claude/skills/audit-tests/scripts/breaks.ts <file>:3,7-9 <file>:2 > <your folder>/breaks.json`, then `node scripts/break-check.ts --list <your folder>/breaks.json`

4. Collect all that are `NOT CAUGHT`, make them together by hand, and run `npx vitest run`, `npm run check` and `npm run lint` once. When all three pass, nothing catches any of them. Leave two breaks in one function for separate runs, since one can hide the other. An agent that checks findings may do the same instead of repeating each break.
5. When something fails, find out which breaks it caught, put those back and run it again. Those don't ship. When the failure doesn't tell, try them one at a time: `breaks.ts` again with `--tests` and the folders whose code runs with this file, such as `src/,shared/,sw/`, `worker/,shared/` or `scripts/,.agents/`.
6. Say for each break what the person using Meep would notice. What the browser or the platform does anyway is a guard too: look at its specification before you call the loss of ours a finding. When reading doesn't settle it, run the app with the break, as [running-the-app.md](../audit/running-the-app.md) describes. Then [take the break back](../audit/common.md#taking-a-change-back).

- The list knows conditions, limits, single statements, awaits and attributes. Write other breaks into the JSON file yourself, in the form that `node scripts/break-check.ts --help` shows: a field left out of an object, two lines swapped, another constant, a line of CSS, HTML or YAML.
- A break in a constant that the test reads too passes on purpose, as T97 wants. Break the comparison instead. The names that devices already hold or that old and new versions share are the exception: T54 asks for a break in the constant itself.
- A break that makes the code loop without an end hangs the tests until you stop Vitest's worker, the `node` process of your worktree at full load. It is then printed as `caught`, with the test file that hung.
- `caught` lists which tests failed or, when the break made none fail, the errors that none of them caught. Keep the lists: T38 needs the tests.
- Name the breaks you tried in the line of the item, by line and change, so that the next audit can take others.
- One break takes about ten seconds with the file's own tests, and with every test from over one minute to more than six, depending on the machine. That is why step 4 tries them together. Run nothing else in the worktree meanwhile. A list in which something fails adds a run of all its tests without a break, sometimes more, as `--help` says.

## Going through the list

The list and everything it asks you to read are more than an agent's context holds. Go through it in these parts, and write the lines and findings of each to your report before you start the next. At the end, put the lines in the order of the criteria.

1. What runs: T1 to T10, and T92
2. Unsteady and slow tests: T11 to T18, and T93
3. Fakes: T19 to T27
4. Breaks in what a device keeps and sends: T43 to T55
5. Breaks in the Worker: T56 to T66
6. Breaks in what the app shows: T67 to T81
7. Breaks in the build and the scripts, and those that cut across the files: T82 to T90, T99 and T100
8. Tests that pass for the wrong reason, and how they are written: T28 to T42, T91, T94 to T98, and T101 to T108. For these, use `test-spots.ts`, and what you noted about the tests you read in parts 4 to 7. T31 to T36, T40, T91, T94 to T98 and T101 to T108 are about every test: read for them the five test files that changed last in each of `src/`, `worker/`, `shared/` and `scripts/` (`git log --format= --name-only -- 'src/*.test.ts' | awk 'NF && !seen[$0]++'`, without those that are gone), and name these files in the lines. Read more only where something looked odd.

In parts 4 to 7, read the source file of an item whole, and of its tests the names and the ones that a break concerns.

When the scope is what changed, take the breaks in the changed files only, and part 8 for the changed tests.

### The scripts

They look up what is the same in every audit, and don't say that something is wrong. Run them from the worktree's root:

- **Ways to break a file**: `breaks.ts`, [above](#breaking-the-code).
- **CI's past**: `node .claude/skills/audit-tests/scripts/ci-history.ts` prints the tests that failed in the last 100 runs, with the runs and their branches, first those that passed again at the same commit. Then come the time of each job, and how many tests the last run on `main` ran, with the slowest. It asks GitHub about a hundred times, which takes a minute or two, and changes nothing there.
- **Places in the tests**: `node .claude/skills/audit-tests/scripts/test-spots.ts` prints tests without a check, checks that run only sometimes or pass for many values, fixed waits, counted calls, guards switched off, and which modules are replaced where.
- **Files without a test of their own**: `node .claude/skills/audit-tests/scripts/untested-files.ts` prints them with the tests that import them.

### When something is missing

- **`gh` isn't there or isn't signed in**: `ci-history.ts` can't run. Settle T1 from `ci.yml` alone, and T11, T12 and T17 from your own runs, and say so in their lines. List T4 and T9 as not checked.
- **Chromium isn't there or doesn't start**: install it as the [setup](../../../docs/CONTRIBUTING.md#development) says. When neither that nor [another build](../audit/running-the-app.md#drive-it-with-a-script) helps, the projects `browser` and `scripts-browser` can't run, so no break in a component counts as tried. List the items of part 6 as not checked. Don't conclude anything from reading alone.
- **A test fails before you broke anything**: run it three times alone. When it passes, it is unsteady (T12). When it doesn't, compare with CI at that commit, and name what differs on your machine.

### Under each heading

What has to hold stands in the criteria. This is how to look:

- **What runs**:
  - For T1, the number of test files that `ci-history.ts` prints for the last run on `main` is what `git ls-tree -r --name-only <its commit>` lists with `.test.ts` at the end.
  - For T3, make each of the mistakes, run the step's command as it stands in `ci.yml`, and put it back. For T92, look at what changed last of what no test covers, and make a mistake in it that its tool should catch. For T4, `gh api "repos/{owner}/{repo}/rules/branches/main"` names the required jobs.
  - For T5, use a temporary file of two tests in each project. For T6, write one temporary test that should trip each guard, and a second one that would see what the first left behind.
  - For T9, compare with what `ci-history.ts` prints. For T10, list what the tests and the dev server don't have, break one line of each, and run every step of CI. The build is in `.cloudflare/output/v1/workers/default/`.
- **Unsteady and slow**:
  - For T11, `ci-history.ts` prints them. Look at whether the test or its code changed since (`git log -- <file>`). If not, make the failure happen, slowing the CPU as [Other checks](../../../docs/TESTING.md#other-checks) describes, and name what the test doesn't wait for. For T12, compare the other failures, which are printed with the run and its branch.
  - For T13, take the fixed waits that `test-spots.ts` prints. For T93, take the fixes of unsteady tests among the last changes of the tests (`git log --oneline -- '*.test.ts'`), and see whether the test only waits longer or is tried again. For T14, make the thing happen a moment later than usual.
  - For T15, run `npx vitest run --sequence.shuffle.tests --sequence.seed=<number>` with three seeds, for each project. For T17, look for a file or test that starts, loads or waits more than it needs: it is a finding when your change makes the job `test` or that file at least five seconds shorter.
  - For T18, break what a test waits for, for one test in each project: the message doesn't name only the time limit.
- **Fakes**:
  - For T19, take the modules that `test-spots.ts` prints as replaced. For any that isn't a boundary, break the call to it in the code: a test fails.
  - For T20, compare a stand-in and the real store member by member. For T24, send the same request in a temporary test in `worker/`, and compare. For T27, run each command that reads, and compare.
- **Passing for the wrong reason**: `test-spots.ts` prints the places.
  - Break what a test names, and see it fail: T28, T34 (each of two promises), T36, T94. For T30, put a wrong value in the place of the right one. For T31, break the setup of one without a neighbor. For T33, ask whether doing nothing would pass.
  - For T35, find the break that only one of two like rows catches. For T38, compare the lists that `break-check.ts` printed: no test fails only for breaks for which another one fails too.
  - For T37, make a change that keeps the behavior and fails the test. For T39, take the line out and run the test, in its file and alone (`-t`), since an earlier test in the file can hide the need.
  - For T40, search the names for what `src/`, `worker/` and `docs/` no longer know. For T41, take the files that `untested-files.ts` prints, and break each condition in them, to see what the tests that import them let through.
- **What a break must not get past**: choose and try breaks as [Breaking the code](#breaking-the-code) says, for each item.
  - For T54, change each name. For T66, break a migration that the last release doesn't have, or a copy of the last one, and stage what you change: `npm run db:check` looks only at git's index.
  - For T67, take out each component and each prop once. For T80, take out one of each kind for each component, and each call that moves the focus. For T87, put in one case that each test should find.
  - The breaks of all the others settle T99. For T100, break what an old version or another tab relies on.
  - For T88, move each comparison. For T89, empty those that the items above left out. For T90, take each one out.

## For a person

Nothing here needs a real phone. List under "For a person" the differences of T22 and T26 that only a real browser or a deployed Meep can settle, with what to compare.

## The references

- [TESTING.md](../../../docs/TESTING.md) is the one on tests, for the levels and the helpers. The promises that a break mustn't get past come from the [hard rules](../../../AGENTS.md#hard-rules), [ARCHITECTURE.md](../../../docs/ARCHITECTURE.md), [UI.md](../../../docs/UI.md) and the comments in the code.
- The rules for tests in any project, and the numbers, are the criteria's own. [left-out.md](left-out.md) says what was left out, and why.
