# What was left out

First read `.agents/project/audit-tests/left-out.md` in the root of the project, if it exists: it says what was left out there beyond this page.

What the references of the criteria ([general](../criteria/tests.md) and [stack](../criteria/stack/tests.md)) hold that isn't in them, and why.

[Where rules go](../working-rules/where-rules-go.md#leaving-a-rule-out-of-an-audit) says which reasons count for the project's own rules. What another reference asks is in the criteria when breaking it lets a mistake through, fails for nothing or costs time, and two people who look would agree on it.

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
