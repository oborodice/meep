# What was left out

What the [checklist](checklist.md)'s references hold that isn't in it, and why.

An item is in the checklist when breaking it lets a mistake through, fails for nothing or costs time, when two people who look would agree on it, and when nothing checks it already.

## TESTING.md

- **"Every module that decides something gets its own test file"**: a missing file alone is no harm. T41 looks for what gets through.
- **The lowest level that can show a behavior**: what a test at a higher level costs is time, and is T17. Where two levels check the same, it is T38.
- **How to write a test** (which helper to use, how to press a button, how to compare a `Blob`, naming locks, passing a time zone): whoever breaks one of these meets a failing or unsteady test, which T11 to T16 look for, or one that can't fail, which T28 to T36 look for.
- **"Export no function only for a test"**: `audit-architecture`, whose script lists the exports.
- **Which project a file belongs to**: `tests/vitest.config.test.ts` checks that it is exactly one. Whether it is the right one shows when it runs.

## REVIEWING.md, Tests

- **"Every branch the change adds or alters"**: for the whole codebase there are thousands, so the breaks are chosen, as [Breaking the code](SKILL.md#breaking-the-code) says.
- **Existing helpers instead of new ones**: costs whoever changes the tests, and hides no mistake. Whether a helper is right is T42.
- **Both themes and both widths**: only where the code or the CSS decides by them: T77, T81.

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
