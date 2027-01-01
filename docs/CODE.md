# Writing code

These rules apply to the code, its comments, the app's size and the scripts. How the tests are divided, and the helpers they use, are in [TESTING.md](TESTING.md), and the rules for the UI in [UI.md](UI.md).

How code is cut and named (files, functions, names, order, types, duplication) is the list [Code](REVIEWING.md#code) in REVIEWING.md. Write by it from the first line, not only when reviewing.

## Worth the code

A change must be worth the code that stays. Weigh how often the problem occurs, and what it does then, against what has to be read, tested and kept working from then on: new files, states and special cases, not only lines. Losing data and security flaws aren't weighed away by being rare.

When it isn't worth it, look for a smaller way: a simpler behavior, a narrower promise, a line in the documents, or leaving it as it is. Say what that leaves out, and why, where the maintainer sees it: in the issue or the pull request body. What a change builds keeps the rules for tests and accessibility, however rare the case. A rare accessibility bug in what already stands is weighed like any other. No part of a reported bug is left out without a word.

## Adding to existing code

Before adding to a file, class or function that exists, or a file to a folder, tell apart what it already holds, as "File boundaries", "Folders", "Class size" and "Function size" in [Code](REVIEWING.md#code) say. Then:

- What belongs to a concern that the file holds goes with it, where that is now, also when that concern should have a file of its own.
- A new concern gets a file of its own, also when the existing file holds several already, unless it is so small that "File boundaries" keeps it where it is used. Lines there that belong to it, but were too few to be a concern so far, move along. A new thing that a function would do gets a function of its own, unless it is a few plain steps on the level of the others.
- When the existing file is the only place for something, such as an entry point, it gains just the access to the new file, when the new concern gets one.
- A new file goes with its group, where that is now, also when that group should have a subfolder. When it is the one that makes a subfolder worth it, the subfolder is made for it, and the group's other files move along in a commit of their own.
- Any other split is a refactoring, with a [pull request of its own](../.agents/skills/working-rules/records.md) or an issue.

## Language

- Japanese: code comments, UI text and test names (`describe`, `it`). Write 「サーバ」, not 「サーバー」.
- English: error messages (console, API responses, Zod, and messages that fail a test), README and `docs/`, and the text that goes into `openapi.yml` (`summary`, `description`, `.describe`). Don't repeat that text in a Japanese comment.

## Comments

What a comment holds is in [Where text goes](REVIEWING.md#where-text-goes), and what goes in the pull request body instead in its [template](../.github/pull_request_template.md).

- Base the numbers the code sets (limits, timeouts, sizes) on measurements, or on a published guideline, and name it in the comment there: the measurement in a few words with its result, or the guideline. The details of a measurement, such as its conditions and the full table, go in the pull request body. A choice about the product needs neither.
- Comments (in tests too) and test names describe a class by what it does, not by its name: a name goes stale when the class changes, and in the app's code Tailwind turns it into CSS ([Conventions](#conventions)).

## Conventions

- Each runtime has its own `tsconfig.json`. Keep Node.js modules and globals such as `Buffer` out of `src/`, `sw/`, `shared/` and `worker/`; a test that needs a Node.js feature takes it with a local type, as `src/test/clock.ts` does for `setImmediate`.
- What `src/`, `sw/` and `shared/` ship runs in the [oldest supported browsers](INSTALL.md#requirements). `tsconfig.shipped.json` stops newer JavaScript functions there, but not newer syntax, new options of older functions or browser features such as `requestIdleCallback`: look those up on MDN. Tests may use newer functions.
- In what `src/`, `sw/`, `shared/` and `worker/` ship, an element taken by its number or key may be missing (`noUncheckedIndexedAccess`). Only `npm run check` says so: an editor uses `tsconfig.json`, which covers the tests too. Write code that needs no check where it is as clear, such as `find` or `for … of`. Elsewhere, `!` stands only where the code around it settles that the element is there, so that a check would never run; a comment says why where the line doesn't show it.
- When Oxfmt splits a `.svelte` closing tag (`</button` and `>`), the line is over 100 characters. Shorten it, e.g. by moving the handler into a named function.
- File names: components in PascalCase (`MemoCard.svelte`), other `.ts` files in kebab-case (`save-image.ts`), test files after the file they test (`MemoCard.browser.test.ts`), and `.svelte.ts` for files that use runes. Import `shared/` as `#shared/…`.
- Svelte: `bind:this` to an object or class property only when the property is `$state` (otherwise the dev build warns `binding_property_non_reactive`). In a class that only reads the element, keep it with `{@attach}` and forget it when it's removed (`link-bubble.svelte.ts`).
- Svelte: removing a component also removes its `<svelte:window>` listeners. Check that no other screen relied on them.
- Key handlers that react to Enter, Esc and the like check `isImeKey(e)` (`src/lib/ime.ts`), not `e.isComposing`: in WebKit the key that commits Japanese input has `isComposing` false.
- Detect "near the viewport" with `observeNear` (`src/lib/near.ts`), not a bare `IntersectionObserver`: browser tests run the app in an iframe, which clips `rootMargin`.
- Tailwind reads every word in `src/` outside the tests (see the `@source` lines in `src/app.css`), comments included, and emits CSS for any word that matches a class or a daisyUI component. When CSS grows without a new class, diff the CSS rules to find the word.
- Workflows: GitHub Actions are pinned to a commit SHA, `actions/checkout` uses `persist-credentials: false`, and every job sets `timeout-minutes` from measured run times, so a hung job fails fast instead of after GitHub's default 6 hours. When adding an action, take the newest release that has been out [as long as a new package](DEPENDENCIES.md#adding-a-package) has to be.

## App size

Keep the app's JS and CSS small, without a fixed limit. Cut size only where the code stays as simple: no hand-kept lists, no reliance on a tool's internals, no hand-written code in place of a library.

When a change ships more code, compare the gzip size before and after it. "Before" is the commit that your branch started from, not the present `origin/main`, which may hold changes that your branch lacks. When the pull request builds on another one, write that one's branch in place of `main`:

```console
$ node scripts/bundle-size.ts "$(git merge-base origin/main HEAD)"   # builds that commit in a temporary worktree
$ node scripts/bundle-size.ts                                        # builds your working tree
```

Built file names differ between builds, so a few bytes of difference is noise. Give the reason for the growth in the pull request.

## Scripts

- A procedure that runs the same way every time (commands in a fixed order, values that can be looked up) is a script. AGENTS.md, the skill and `docs/` say when to run it and keep only the steps that need judgment. [Where code goes](ARCHITECTURE.md#where-code-goes) says which folder it goes in.
- It is TypeScript run with `node`, so the type check, lint and format cover it.
- Its entry is an exported `main` (a module that only other scripts import has none):
  - It takes the argument list, a `Shell` (`scripts/shell.ts`) for the commands it runs and anything else it needs from outside, and returns the exit code instead of exiting.
  - It reads the arguments with `readArgs` (`scripts/args.ts`), and prints why it stopped with `printFailure` (`scripts/failure.ts`).
  - In between, it shows the whole flow from top to bottom: a step with details of its own is a function with a name, and a short, plain step stays in `main`.
- It calls `main` with `process.argv.slice(2)` and `realShell` under `if (import.meta.main)`. Comparing `process.argv[1]` with the module's path fails through the skill's symlink (`.claude/skills/`), and the script silently does nothing.
- Its test passes the fake from `scripts/test/fake-shell.ts` to `main`, once for each form of the arguments (wrong ones too), and to each function that decides something (which way to go, when to stop).
- What it changes only while it runs (a temporary folder, a worktree, a file), it undoes in a `finally`, also after Ctrl-C. For that, an empty handler for `SIGINT` and `SIGTERM` under `import.meta.main` lets the running command, which Ctrl-C reaches too, stop first, as in `scripts/bundle-size.ts`.
