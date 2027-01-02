# What was left out

First read `.agents/project/audit-tests/left-out.md` in the root of the project, if it exists: it says what was left out there beyond this page.

What the references of the criteria ([tests.md](../criteria/tests.md)) hold that isn't in them, and why. What was left out of the guide on a tool, such as a framework or a platform, stands in the page that `what-to-read.ts --viewpoint` names together with this one, if it names one.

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

## The code that tests call

- **Exports that only a test uses**: `audit-architecture` (A64), whose script lists them.

## Checks that others have

- **Coverage**: a line that runs may still go unchecked, so a percentage says nothing about what gets through. Measuring it would also need another package.
- **A mutation testing tool**, such as [Stryker](https://stryker-mutator.io): it would run every break against every test, which takes days with the tests that need a browser, and most of what it leaves is nothing that a person would notice. `breaks.ts` makes the same kinds of breaks and leaves the choice to you.

## Left to the others

- **Whether the app works in browsers that the tests don't run in**: the viewpoints look for what differs, each for its own part: B64 in `audit-bugs`, and the lists "For a person".
- **How fast the app is**: `audit-performance`. The machines of CI differ too much for a test that checks a time.
- **Whether the skills lead an agent to good work**: the [smoke test](../smoke-test/SKILL.md).
