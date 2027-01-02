# What was left out

First read `.agents/project/audit-tests/left-out.md` in the root of the project, if it exists: it says what was left out there beyond this page.

What the references of the criteria ([general](../criteria/tests.md) and [stack](../criteria/stack/tests.md)) hold that isn't in them, and why.

[Where rules go](../working-rules/where-rules-go.md#leaving-a-rule-out-of-an-audit) says which reasons count for the project's own rules. What another reference asks is in the criteria when breaking it lets a mistake through, fails for nothing or costs time, and two people who look would agree on it.

## Software Engineering at Google

Chapters 11 to 14, read whole on 2027-01-02.

- **Shares of small, medium and large tests**: a share says nothing about a single test. T96 does.
- **Sizes of tests that tools enforce**: the projects of the test runner do this.
- **Running an unsteady test again while there are few**: T93 asks for the cause.
- **No tests of their own for small helper parts**: T41, so that a break is found where it is.
- **Given, when and then as a visible form**: style.
- **Tests for every fake, also run against the real thing**: T20 to T27 compare the two, and T42 asks for a test of a helper that decides something.
- **Owners of fakes and tests, marks that forbid faking a type, courses**: for many teams.
- **Ways to put a fake in, such as dependency injection**: the book itself calls them less important in JavaScript.
- **Recording real traffic, to play it back or to compare two versions**: it would hold the private data of those who use the app.
- **Load tests**: `audit-performance` measures.
- **Checks on the running service, staged releases, faults in production, experiments on users**: these test a service in operation, not a change. Whether a deploy works is `audit-operations`'s.
- **All that a test needs to be understood in the test itself, not in its setup**: two readers wouldn't agree on what is needed.
- **No logic in tests**: T32 and T29 hold what goes wrong by it. The rest is style.
- **Clear failure messages everywhere**: T18 asks it of waits, where a message says least.
- **Acceptance tests in a language for customers**: for customers who read the tests.

## superpowers, writing-good-tests.md

The page at caa1826c, read whole on 2027-01-02.

- **Always writing the test first**: a way to work. What counts is that the test was seen to fail (T94).
- **Breaks that are only thought through**: T94 makes them, which proves more.
- **Every limit written as a plain number**: T97 asks it where the test's name states the number. Elsewhere it takes the limit from the code's constant.

## Vitest's pages

Read on 2027-01-02, some of them in part, and Snapshots with them. The other pages of its guide weren't read.

- **Replacing child components**: T19 keeps them real.
- **Mock Service Worker for requests**: another package. T24 compares the answers with the real server's.
- **Random input made by a tool (property-based tests)**: another package. T88 names the edges.
- **Snapshots**: they accept any output once, a wrong one too.
- **Groups by function, and files split at a few hundred lines**: style, or `audit-refactoring`.
- **How to write a prompt**: says nothing about what a good test is.
- **Replacing a module by `vi.mock(import(…))`, not by its path as text**: the type check then sees a path that doesn't exist, but not a stand-in with an unknown name, which `satisfies` (T21) stops.

## The code that tests call

- **Exports that only a test uses**: `audit-architecture` (A64), whose script lists them.

## Checks that others have

- **Coverage**: a line that runs may still go unchecked, so a percentage says nothing about what gets through. Measuring it would also need another package.
- **A mutation testing tool**, such as [Stryker](https://stryker-mutator.io): it would run every break against every test, which takes days with the tests that need a browser, and most of what it leaves is nothing that a person would notice. `breaks.ts` makes the same kinds of breaks and leaves the choice to you.
- **Skipped, focused and commented-out tests**: Oxlint's rules for Vitest stop the first two. `test-spots.ts` prints commented-out tests, and skipped ones let through with an `oxlint-disable` comment.
- **The remaining rules of Oxlint for tests**: about style.

## Left to the others

- **Whether the app works in browsers that the tests don't run in**: the viewpoints look for what differs, each for its own part: B64 in `audit-bugs`, and the lists "For a person".
- **How fast the app is**: `audit-performance`. The machines of CI differ too much for a test that checks a time.
- **Whether the skills lead an agent to good work**: the [smoke test](../smoke-test/SKILL.md). Their scripts are here: T85, T86.
