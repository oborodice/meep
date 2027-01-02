# Work an issue: Meep

What holds here beyond the [work-issue](../skills/work-issue/SKILL.md) skill, by its headings. How to look for issues and open them is in [working-rules.md](working-rules.md).

- "The project's repository" is `oborodice/meep`, also where a number such as #402 names an issue.
- The documents for each kind of change are listed in [AGENTS.md](../../AGENTS.md#documents). The project's own scripts, such as `break-check`, are in the repository's `scripts/`, as [Where code goes](../../docs/ARCHITECTURE.md#where-code-goes) places them.
- The fix of a severe security flaw follows [Fixing a severe security flaw](../../docs/MAINTAINING.md#fixing-a-severe-security-flaw) too, which adds the raised version and the release. Read it before step 1. The commands that CI runs are those of the jobs `static` and `test` in [`ci.yml`](../../.github/workflows/ci.yml).

## 1. Read the record

- Where the first check of AGENTS.md lists a script that step 1 or 2 runs, run the old copy all the same, and go by its `--help` where that differs from the skill's page. The worktree of step 2 has the present scripts, in a follow-up or on an earlier run's branch once `squash.ts` has run there.
- The early work left little to look back at, because it was done before the project used pull requests and issues.
- [Running the app](audit/running-the-app.md) says how to run and drive the app, also in the worktree of a check.
- A check for #402 ([step 9](#9-issues)) doesn't count as left of the issue.

## 2. Set up a worktree

The main checkout may be running `npm run dev`. The file with secrets that the worktree lacks is `.dev.vars`.

## 4. Implement and test

- Check each new test, and each whose expected result you changed, with `break-check`, as [Checking that a test catches a break](../../docs/TESTING.md#checking-that-a-test-catches-a-break) and its `--help` describe. For several breaks, write the list file to your scratchpad folder.
- [Other checks](../../docs/TESTING.md#other-checks) says how to reproduce a flaky failure, and what to check after a change to what the page loads.
- Run the tests with `npx vitest run <file>…`. Name the Node.js tests (projects `unit`, `unit-svelte` and `device`) among them when they import what changed. Read the Errors line as well as Tests. Name the skills' own tests by their `.agents/skills/` path: Vitest doesn't follow the `.claude/skills/` symlink and finds no tests there.
- On every change, before each round of the [review](../skills/work-issue/SKILL.md#5-review), stage new files (`git add`, since some of these tests see only the files that git knows) and run `npx vitest run --project unit tests/ scripts/ .agents/`. It takes about half a minute. Among these are the tests that read the repository as a whole, such as its links, its commands and the texts of the skills: a change anywhere can break them, and often no changed file leads to them.
- CI logs give a test's time only when it exceeds 300 ms.
- Before adding a package, or when the change ships more code, run the scripts that the project's part of A70 in the criteria on architecture (`what-to-read.ts` prints it with the item) and [App size](../../docs/CODE.md#app-size) name, and put what they print under "Decisions" and "Checked". After a conflict in shipped code, run `bundle-size.ts` again.
- Left to CI are the full suite (`npm test`) and whole projects such as `--project browser`. The installed PWA is another thing that you can't check.

## 6. Screenshots after

Compare them with existing parts as [Look](../../docs/UI.md#look) asks. Classes written only in the temporary test aren't in the CSS, so apply an option that you didn't build with `style` or attributes.

## 8. Pull request

- "Checked" also names Svelte warnings and CSP checks, when the change touches what the page shows or loads.
- A smoke test that you couldn't make is linked under "Left" by the full URL of its skill on `main`.

## 9. Issues

Checks on a real device, or in a browser that the tests don't run in, are collected in #402.

## Conflicts

The other three checks of the hook are in [Tests and checks](../../docs/CONTRIBUTING.md#tests-and-checks).

## From a fork

[CONTRIBUTING.md](../../docs/CONTRIBUTING.md#from-a-fork) says how the remotes are set up, and which repository `gh` takes. Into `oborodice/meep`, run the check at the start of AGENTS.md's hard rules again once the remotes are right: until then it compared with the fork.

## Screenshots

Write a temporary browser test next to `src/App.browser.test.ts` that renders `App.svelte` with the same `vi.mock` fakes and the same resets in `beforeEach`.

- The widths are `NARROW` and `WIDE` (`src/test/viewport.ts`). For a touch device, call `emulateTouchScreen` (`src/test/touch.ts`) before rendering.
- Set the theme as `src/App.browser.test.ts` does, after `render(App)`: `localStorage.setItem(THEME_KEY, "dark")`, then dispatch a `storage` event for `THEME_KEY`. Before the render, nothing listens yet and the shot stays light.
- `page.screenshot({ path })` writes only inside the project, relative to the test file. Write to `../.vitest/screenshots/before/…`, `after/…` or `options/…`, which git ignores. An earlier round's go to `.vitest/screenshots-round<n>/`.
- For the focus ring, move the focus with `userEvent.tab()`, or press a key first, as `src/app.css.browser.test.ts` does.
- Zooming in on a part comes out blank. The image of the whole page is taller than the viewport, and blank below it.
- Wait for what appears late with `await expect.element(…).toBeVisible()`, and for animations with `await animationsDone(document.body)`, from `src/test/wait.ts`.
- Keep the output folder in a constant in the temporary test (`before` or `after`), and change it between the shots: browser tests can't read `process.env`.
