# What was left out

What the references of the criteria ([general](../../criteria/tests.md), [stack](../../criteria/stack/tests.md) and [project](../../criteria/project/tests.md)) hold that isn't in them, and why.

[Auditing the whole codebase](../../../docs/REVIEWING.md#auditing-the-whole-codebase) says which reasons count for TESTING.md and REVIEWING.md. What another reference asks is in the criteria when breaking it lets a mistake through, fails for nothing or costs time, and two people who look would agree on it.

## TESTING.md

- **"Export no function only for a test"**: `audit-architecture` (A64), whose script lists the exports.
- **Which project a file belongs to**: `tests/vitest.config.test.ts` checks that it is exactly one. Whether it is the right one shows when it runs.

## REVIEWING.md, Tests

- **"Every branch the change adds or alters"**: for the whole codebase there are thousands, so T43 to T90 take chosen breaks, as [Breaking the code](SKILL.md#breaking-the-code) says.
- **Both themes and both widths**: only where the code or the CSS decides by them: T81.

## Checks that others have

- **Coverage**: a line that runs may still go unchecked, so a percentage says nothing about what gets through. Measuring it would also need another package.
- **A mutation testing tool**, such as [Stryker](https://stryker-mutator.io): it would run every break against every test, which takes days with the tests that need a browser, and most of what it leaves is nothing that a person would notice. `breaks.ts` makes the same kinds of breaks and leaves the choice to you.
- **Skipped, focused and commented-out tests**: `npm run lint` stops the first two. `test-spots.ts` prints commented-out tests, and skipped ones let through with an `oxlint-disable` comment.
- **The remaining rules of Oxlint for tests**: about style.

## Left to the others

- **Whether the app works in Safari and Firefox**: the tests run in Chromium only. The viewpoints look for what differs, each for its own part: B64 in `audit-bugs`, and the lists "For a person".
- **How fast the app is**: `audit-performance`. No test checks a time, on purpose: the machines of CI differ too much.
- **Whether the skills lead an agent to good work**: the [smoke test](../../../docs/REVIEWING.md#smoke-testing-how-agents-work). Their scripts are here: T85, T86.
- **What happens on GitHub after `main`** (the API reference, the updates of packages, the assignment of pull requests): a failure shows there and harms no one's Meep.
