---
name: work-issue
description: Take one GitHub issue to a pull request in a fresh worktree, or continue an open pull request from review feedback. Use when given an issue number to implement, or an issue, a pull request and feedback to address.
argument-hint: "<issue> [<pr> <feedback>]"
context: fork
---

# Work an issue

You get an issue number, and for a follow-up also a pull request number and the maintainer's feedback. You have no other context: the issue, the pull request and the repository are the whole record. Write everything a later agent needs into them.

Follow [AGENTS.md](../../../AGENTS.md) throughout. The review rounds below check against [docs/REVIEWING.md](../../../docs/REVIEWING.md). The skill's own scripts are in its [scripts/](scripts/) folder, and the project's, such as `break-check` (step 4), in the repository's `scripts/`, as AGENTS.md (Code) places them. Run every command as written from the repository's root: the main checkout's for steps 1 and 2, then the worktree's.

## 1. Read the record

Run `node .claude/skills/work-issue/scripts/read-record.ts <issue> [<pr>]`. It prints the issue, and for a follow-up the pull request, its comments, review comments, commits and changed files.

Done when you can state, in a few lines, what the change must do and, for a follow-up, what the feedback asks for. Where the issue names files or docs that no longer exist, the code is the source of truth.

## 2. Set up a worktree

For new work, run `node .claude/skills/work-issue/scripts/setup-worktree.ts --new <branch>` with a short kebab-case name; it creates the branch from `origin/main`. For a follow-up, run `node .claude/skills/work-issue/scripts/setup-worktree.ts <branch>` with the pull request's branch; it checks the branch out from `origin`. Either way the worktree is the main checkout's `.claude/worktrees/<branch>`, with `node_modules` copied from the main checkout, and the script prints its path.

The script locks the worktree (`git worktree lock`) while you work in it, so no other agent enters it.

- It stops when the name is already taken by another worktree or branch: pick another name.
- A follow-up reuses the worktree an earlier run left, moved to the branch on `origin`. It stops when that worktree is locked or has uncommitted changes: another agent may be using it, so end with the report and say so.
- `publish.ts` unlocks the worktree once CI passes. When you end before that (a question you must ask before building, or giving up), unlock it yourself: `git worktree unlock <path>`.

Work only in this worktree, and change only tracked files there. The main checkout may be running `npm run dev`. The worktree has no `.dev.vars`; leave it that way.

## 3. Screenshots before

If the change alters the UI, take the "before" screenshots now (see [Screenshots](#screenshots)).

- For a follow-up, "before" is the pull request as it stands. When you retake screenshots, first move the earlier round's to `.vitest/screenshots-round<n>/`, so the folders hold only this round.
- When the UI stays as it is, take none, here or in step 6, and say so in the report. A refactoring meant to keep the look is the exception: shoot one affected state before and after, to show it didn't change.
- When what changes lies outside the page (the system bars, the launch screen), take none, and put checking it under "Left".

## 4. Implement and test

Implement the change and its tests.

- Each new test: see it pass, then break the code it covers and see it fail, with `node scripts/break-check.ts <file> <search> <replace> <test-file>…` from the repository's root. A change with no new test needs no break check; say so under "Checked".
  - It replaces the one occurrence of `<search>`, runs the tests and reports whether they caught the break. When `<search>` or `<replace>` starts with `-`, put `--` before the arguments.
  - For several breaks, write them to a list file in the scratchpad and pass it with `--list`; `node scripts/break-check.ts --help` shows the file's shape. It tries each break in turn and prints a line for each: caught (with the failing tests), not caught, or not run (with the reason).
  - Your worktree is the copy of the project that AGENTS.md asks you to break code in.
  - When a test passes a break on purpose, say why under "Checked": another test covers that case (name it), or the test reads the value you changed.
- A fix for a flaky test: reproduce the failure first, then see the fix remove it. Slowing the CPU reproduces timing failures more reliably than parallel runs: `chromium().send("Emulation.setCPUThrottlingRate", { rate: 60 })`, with `chromium` from `src/test/chromium.ts`.
- A check that covers every test (shared test setup, such as a guard in `src/test/browser-setup.ts`) has no test of its own: write a temporary test that should trip it, see it fail, then delete that test.
- A change with no code a test can cover (workflows, config): check it with the tool that reads it, such as actionlint, and see that tool catch a deliberate mistake.
- Measure the numbers the change sets, as AGENTS.md asks, or name the published guideline they follow (such as 44pt touch targets); a recent sample is enough, such as the last 20 CI runs from `gh run list` and `gh run view`, or a few local runs under load. CI logs give a test's time only when it exceeds 300 ms.
- Run the tests for what changed: `npx vitest run <file>…`, naming the files. When you change a shared part (a component or helper used elsewhere, such as `IconButton`), also run the tests of the files that import it. Name the Node.js tests (projects `unit`, `unit-svelte` and `device`) among them when they import what changed. Read the Errors line as well as Tests. Name this skill's own tests by their `.agents/skills/work-issue/` path: Vitest doesn't follow the `.claude/skills/` symlink and finds no tests there.
- Before adding a package, or when the change ships more code, run the scripts that AGENTS.md names (Dependencies, Platform), and put what they print under "Decisions" and "Checked".
- After changing what the page loads (another origin, another WebAssembly module), check for CSP violations under `npm run preview`: the dev server doesn't apply `_headers`.

Leave the full suite (`npm test`), and whole projects such as `--project browser`, to CI. List the checks you can't do under "Left": those that need signing in, a real phone, or the installed PWA.

## 5. Review rounds

Run three reviews in this order, each as its own loop:

1. Tests, against [Tests](../../../docs/REVIEWING.md#tests).
2. Refactoring, against [Code](../../../docs/REVIEWING.md#code).
3. Docs and wording, against [Docs and wording](../../../docs/REVIEWING.md#docs-and-wording). Update AGENTS.md: fix the lines the change makes untrue, and add a lasting project rule the work showed that the code doesn't.

In each round:

- Read the whole diff against `origin/main` again, not only the last fixes, and apply every item of the checklist. In a follow-up too, every loop reviews the whole diff, even when the feedback touched only text.
- For each problem found, search the codebase for the same pattern and fix those too, in a commit of their own when they are outside the issue. When that fix would outgrow this pull request, open a new issue for it instead (step 9).
- Leave out what the issue or its comments already deferred or dropped.

Fix what you find, then start the next round.

- A loop ends when a round finds nothing. That round counts toward the rounds you report, and a fix counts in the loop that found it.
- If the refactoring or docs loop changed code or tests, not only comments, run the tests review loop again at the end.
- Stop any loop at five rounds and put what is left under "Left" in the pull request body.

## 6. Screenshots after

If the UI changed, take the "after" screenshots with the same states and sizes as before. Look at them: each size and space should suit what that content is for, not only match its neighbors. Compare them with existing parts that do the same job, as AGENTS.md asks.

When the issue leaves a visual choice open, it is a [question](#questions) for the maintainer. Screenshot every option, the chosen one included, in `options/<option>/`, in the states where the options differ, with the same file names as `after/`. Apply an option you didn't build with `style` or attributes from the temporary test: classes written only there aren't in the CSS. An option that keeps things as they are needs no folder; point at `before/`.

## 7. Commit

- Split commits by meaning, as AGENTS.md describes. For new work, run `git reset origin/main`, which keeps the changes, then stage each meaning with `git add <path>…` and commit it in turn. When one file holds two meanings, copy its final version to the scratchpad, write its first version, stage and commit it, then put the final version back.
- Follow-up: commit each change with `git commit --fixup <commit>`, naming the commit it belongs to, then run `node .claude/skills/work-issue/scripts/squash.ts`. It folds the fixups into their commits and, since a rebase skips the pre-commit hook, runs `npm run check`, `npm run lint` and `npm run format:check`.
  - A fixup takes everything staged, a `git mv` included: stage each change's files just before its fixup.
  - Add a commit only when the feedback adds a new meaning.
  - When one file's change belongs to two commits, fix up each part in turn, as for two meanings in new work.
  - When a commit's subject no longer fits, whichever commit it is, add an empty commit: `git commit --allow-empty -m "amend! <old subject>" -m "<new subject>"`, with the attribution lines as further `-m`. `squash.ts` replaces that commit's whole message with all but the first line of this one. (`git commit --fixup=reword:<commit>` does the same but refuses `-m`.)
  - When the commits need a new order, a new commit before an existing one, or an existing one dropped, rebuild them as for new work.
- After the one-line subject, add any attribution lines your tool asks for.

## 8. Pull request

Write the body below to a file and run `node .claude/skills/work-issue/scripts/publish.ts <body-file> "<title>"`.

- It pushes the branch (with `--force-with-lease` once a pull request exists), then creates the pull request or updates its body and the title you pass.
- It waits for CI and prints the URL and the checks. CI can take ten minutes, so give the command a long timeout. When the required checks pass, it unlocks the worktree (step 2).
- The title is the commit subject when there is one commit, else a summary in the same style.

In a follow-up:

- Rewrite the whole body so it describes the pull request as it now stands. Mark numbers you didn't measure again as coming from an earlier round.
- Pass the title only to change it.
- Reply to the feedback with `gh pr comment <pr>`: what changed, and what you didn't do and why.

The body, in English:

```markdown
Closes #<issue>.

## What changed

<bullets: behavior, not file lists>

## Decisions

<choices made and why; what was left out; questions for the maintainer, with numbered options>

## Checked

<tests run, rounds each review loop took, Svelte warnings and CSP checks, screenshots taken>

## Left

<checks you couldn't do, items from capped review rounds, follow-ups with their issue links (step 9); "Nothing" if none>
```

End the body with any attribution lines your tool asks for.

When CI fails, `publish.ts` exits with an error and the worktree stays locked. It prints the end of each failed job's log; read more with `gh run view --job <job-id> --log-failed`. Then:

- A failure the change caused: reproduce it locally, fix it, fold the fix into its commit with `node .claude/skills/work-issue/scripts/squash.ts` (step 7) and run `node .claude/skills/work-issue/scripts/publish.ts` again.
- A failure in a test the change doesn't touch: run that test locally. If it passes, the test is flaky: open or comment on an issue for it (step 9), rerun it with `gh run rerun <run-id> --failed` (the run's ID is in the check's URL), and run `node .claude/skills/work-issue/scripts/publish.ts` again to wait for it.
- Stop after three attempts: unlock the worktree (step 2), and put the failure under "Left" and in the report.

Stop at the pull request; the maintainer reviews and merges.

## 9. Issues

Comment on the issue (`gh issue comment <issue>`) with anything a later reader of the issue needs: decisions, measurements, surprises, what was deferred, and what an earlier comment left open that is now done. If there is nothing like that, skip the comment.

Open an issue for each problem you found that this pull request doesn't fix:

- work outside this issue, such as the same pattern elsewhere or a bug nearby
- problems in existing code, `docs/` or AGENTS.md: a rule the code breaks, a line that is no longer true, a rule that is missing
- problems in this skill, its references or its scripts: a step that was unclear, wrong or missing, a script that failed (give the step and the exact error), or a step you did by hand that runs the same way every time and so belongs in a script (AGENTS.md, Code)

First search the open issues (`gh issue list --search "<words>"`). When one already covers the problem, comment on it with what you found instead of opening another. Write each issue so it stands on its own: what is wrong, where, how you found it (this issue and pull request), and a proposal. Give it one label (`gh issue create --label <label>`): `bug` for something broken, `documentation` for a change only to `docs/`, AGENTS.md or this skill's text, `enhancement` for anything else. Leave out what this pull request already fixes.

## 10. Report

End with this report, written in Japanese whatever language the request came in. Keep it short: a few bullets per item, no headings beyond the items.

- the pull request URL and the CI result
- the screenshot paths (before, after and options), as absolute paths
- the issue comment, if any
- what is left
- the issues opened or commented on, as URLs
- last, the [questions](#questions) for the maintainer, numbered

## Questions

When a choice belongs to the maintainer (a behavior the issue leaves open, a look, a trade-off), ask it as a question with options:

- Number the options, each with its upside and downside in a line, and mark one "(recommended)" with the reason.
- If the work can go on, build the recommended option, and put the question under "Decisions" in the pull request body as well as in the report. The maintainer's answer comes back as feedback for a follow-up.
- If the options lead to different work, so that a wrong guess would waste most of it, stop before building and end with the report and the question.

## Screenshots

Take them of the real app: a temporary browser test next to `src/App.browser.test.ts` that renders `App.svelte` with the same `vi.mock` fakes and the same resets in `beforeEach`. Placing components in a hand-made frame gives the wrong spacing and widths.

- Cover the light and dark themes, and `NARROW` and `WIDE` widths (`src/test/viewport.ts`), in the states the change affects. For a touch device, call `emulateTouchScreen` (`src/test/touch.ts`) before rendering. Name each file by what it shows (`dark-narrow-editing.png`), the same in `before/` and `after/`.
- Set the theme as `src/App.browser.test.ts` does, after `render(App)`: `localStorage.setItem(THEME_KEY, "dark")`, then dispatch a `storage` event for `THEME_KEY`. Before the render, nothing listens yet and the shot stays light.
- `page.screenshot({ path })` writes only inside the project, relative to the test file. Write to `../.vitest/screenshots/before/…`, `after/…` or `options/…`, which git ignores.
- A keyboard focus ring shows only after keyboard use: move focus with `userEvent.tab()`, or press a key before focusing from code, as `src/app.css.browser.test.ts` does.
- Shoot the whole page; zooming in on a part comes out blank. The image is taller than the viewport, and blank below it.
- Before each shot, wait for anything that appears late (`await expect.element(…).toBeVisible()`) and for animations (`await animationsDone(document.body)`, from `src/test/wait.ts`).
- Keep the output folder in a constant in the temporary test (`before` or `after`), and change it between the shots: browser tests can't read `process.env`.
- Between the before and after shots, keep the temporary test outside the worktree, in a folder of your own in the scratchpad, so checks and commits don't pick it up; copy it back for the after shots. Delete it at the end.
