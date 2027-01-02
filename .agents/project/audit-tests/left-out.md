# What was left out: Meep

What was left out here beyond [the skill's page](../../skills/audit-tests/left-out.md), by its headings and one of its own.

## TESTING.md

- **Which project a file belongs to**: `tests/vitest.config.test.ts` checks that it is exactly one. Whether it is the right one shows when it runs.

## Checks that others have

- **Skipped, focused and commented-out tests**: `npm run lint` stops the first two.

## Left to the others

- **Whether the app works in browsers that the tests don't run in**: these are Safari and Firefox, since the tests run in Chromium only.
- **Whether the skills lead an agent to good work**: their scripts are here, T85 and T86.
- **How fast the app is**: no test checks a time, on purpose.
- **What happens on GitHub after `main`** (the API reference, the updates of packages, the assignment of pull requests): a failure shows there and harms no one's Meep.
