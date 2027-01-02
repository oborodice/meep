# Tests: Meep

What holds here beyond the [audit-tests](../skills/audit-tests/SKILL.md) skill, by its headings. Meep's own criteria are in [criteria/tests.md](criteria/tests.md), and what was left out is in [left-out.md](audit-tests/left-out.md). The document on the tests is [TESTING.md](../../docs/TESTING.md). The promises that a break mustn't get past come from the [hard rules](../../AGENTS.md#hard-rules), [ARCHITECTURE.md](../../docs/ARCHITECTURE.md), [UI.md](../../docs/UI.md) and the comments in the code.

## What counts as a finding

What the app keeps, for the severity, are memos.

## What belongs to others

A mistake that is there now and needs a failed request or several devices, tabs or versions belongs to `audit-sync`.

## Breaking the code

- `node scripts/break-check.ts --list <your folder>/breaks.json` tries the list (step 3). What no test caught is `NOT CAUGHT`. `caught` lists which tests failed or, when the break made none fail, the errors that none of them caught. A break that hung is printed as `caught` too, with the test file that hung.
- `node scripts/break-check.ts --help` shows the form of the list.
- All tests, the type check and the lint (step 4) are `npx vitest run`, `npm run check` and `npm run lint`. What else CI runs, such as `npm run build` and `scripts/check-build.ts`, stands in [`ci.yml`](../../.github/workflows/ci.yml).
- The folders for `--tests` (step 5) are `src/,shared/,sw/`, `worker/,shared/` or `scripts/,.agents/`.
- One break takes about ten seconds with the file's own tests, and with every test from over one minute to more than six, depending on the machine. A list in which something fails adds a run of all its tests without a break, sometimes more, as `--help` says.

## Going through the list

The top folders of part 8 are `src/`, `worker/`, `shared/` and `scripts/`.

### When something is missing

[CONTRIBUTING.md](../../docs/CONTRIBUTING.md#development) says how to install Chromium. Without it, the projects `browser` and `scripts-browser` can't run.

### Under each heading

- **What runs**: CI's workflow is `ci.yml`. For T10, the build is in `.cloudflare/output/v1/workers/default/`.
- **Unsteady and slow**: for T11, [Other checks](../../docs/TESTING.md#other-checks) describes how to slow the CPU. For T17, CI's job with the tests is `test`.
- **Fakes**: for T24, the temporary test is in `worker/`.
- **Passing for the wrong reason**: for T40, the code of the app and the server is in `src/` and `worker/`.
- **What a break must not get past**: for T66, stage what you change: `npm run db:check` looks only at git's index.
