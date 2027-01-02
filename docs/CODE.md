# Writing code

These rules are about the language of each text, comments, documents, Meep's conventions, the app's size and the scripts. How the tests are divided, and the helpers they use, are in [TESTING.md](TESTING.md), and the rules for the UI in [UI.md](UI.md).

What holds for code in any project, such as how files, functions and folders are divided and named, and when a change is worth its code, isn't repeated here: agents read it in the criteria ([within a file](../.agents/skills/criteria/refactoring.md), [across files](../.agents/skills/criteria/architecture.md)).

## Language

- Japanese: code comments, UI text and test names (`describe`, `it`). Write 「サーバ」, not 「サーバー」.
- English: error messages (console, API responses, Zod, and messages that fail a test), README and `docs/`, and the text that goes into `openapi.yml` (`summary`, `description`, `.describe`). Don't repeat that text in a Japanese comment.
- English text is in American spelling, wherever it stands.

## Comments

- A comment gives the reason that holds only at that place. It stands on its own: what it relies on is in the repository or a published source, not in an issue or a pull request.
- A limit, a time or a size rests on a measurement or a published guideline, and the comment there names it: the measurement in a few words with its result, or the guideline. The details go in the pull request. A choice about the product needs neither.
- Describe a class by what it does, not by its name, also in the names of tests: a name goes stale when the class changes, and outside the tests Tailwind turns it into CSS ([Conventions](#conventions)).

## Documents

- A line belongs in `docs/`, apart from INSTALL.md, only when a change somewhere else in the code would need it and couldn't find it in the code that it touches. What holds at one place is a comment there. What a reader finds by looking stays out, such as a value in a configuration file or what `--help` shows.
- The [list in AGENTS.md](../AGENTS.md#documents) says which document holds what.
- No code block stands inside an ordered list.
- `npm run lint` also checks the form of Markdown with rumdl (`.rumdl.toml`). When it reports a paragraph as too long, divide it where its subject changes, not at the limit. An item of the criteria stays on one line: make it two items instead.
- `npx vitest run tests/markdown` checks the relative links with their headings, the scripts that commands run, and the imports in TypeScript examples.

## Conventions

- Each runtime has its own `tsconfig.json`. Keep Node.js modules and globals such as `Buffer` out of `src/`, `sw/`, `shared/` and `worker/`; a test that needs a Node.js feature takes it with a local type, as `src/test/clock.ts` does for `setImmediate`.
- What `src/`, `sw/` and `shared/` ship runs in the [oldest supported browsers](INSTALL.md#requirements). `tsconfig.shipped.json` stops newer JavaScript functions there, but not newer syntax, new options of older functions or browser features such as `requestIdleCallback`: look those up on MDN. Tests may use newer functions.
- In what `src/`, `sw/`, `shared/` and `worker/` ship, an element taken by its number or key may be missing (`noUncheckedIndexedAccess`). Only `npm run check` says so: an editor uses `tsconfig.json`, which covers the tests too. Write code that needs no check where it is as clear, such as `find` or `for … of`. Elsewhere, `!` stands only where the code around it settles that the element is there, so that a check would never run; a comment says why where the line doesn't show it.
- File names: components in PascalCase (`MemoCard.svelte`), other `.ts` files in kebab-case (`save-image.ts`), test files after the file they test (`MemoCard.browser.test.ts`), and `.svelte.ts` for files that use runes. Import `shared/` as `#shared/…`, or by its path below a `package.json` of its own, as in `.agents/skills/audit/scripts/`, where Node.js doesn't know that name.
- Key handlers that react to Enter, Esc and the like check `isImeKey(e)` (`src/lib/ime.ts`), not `e.isComposing`: in WebKit the key that commits Japanese input has `isComposing` false.
- Detect "near the viewport" with `observeNear` (`src/lib/near.ts`), not a bare `IntersectionObserver`: browser tests run the app in an iframe, which clips `rootMargin`.
- Tailwind reads every word in `src/` outside the tests (see the `@source` lines in `src/app.css`), comments included, and emits CSS for any word that matches a class or a daisyUI component. When CSS grows without a new class, diff the CSS rules to find the word.

## App size

Keep the app's JS and CSS small, without a fixed limit. Cut size only where the code stays as simple: no hand-kept lists, no reliance on a tool's internals, no hand-written code in place of a library.

When a change ships more code, compare the gzip size before and after it. "Before" is the commit that your branch started from, not the present `origin/main`, which may hold changes that your branch lacks. When the pull request builds on another one, write that one's branch in place of `main`. The first command builds that commit in a temporary worktree, the second your working tree:

```sh
node scripts/bundle-size.ts "$(git merge-base origin/main HEAD)"
node scripts/bundle-size.ts
```

Built file names differ between builds, so a few bytes of difference is noise. Give the reason for the growth in the pull request.

## Scripts

- What runs the same way every time, such as commands in a fixed order, is a script. [Where code goes](ARCHITECTURE.md#where-code-goes) says which folder it goes in.
- It is TypeScript run with `node`, so the type check, lint and format cover it. The scripts of the skills have the same form, with parts of their own, in `.agents/skills/working-rules/scripts/` and `.agents/stacks/*/scripts/`, in place of those in `scripts/`. `audit-sync` and the scripts in `.agents/project/` belong to this project and use those in `scripts/`.
- Its entry is an exported `main` (a module that only other scripts import has none):
  - It takes the argument list, a `Shell` (`scripts/shell.ts`) for the commands it runs and anything else it needs from outside, and returns the exit code instead of exiting.
  - It reads the arguments with `readArgs` (`scripts/args.ts`), and prints why it stopped with `printFailure` (`scripts/failure.ts`).
- It calls `main` with `process.argv.slice(2)` and `realShell` under `if (import.meta.main)`. Comparing `process.argv[1]` with the module's path fails through the skill's symlink (`.claude/skills/`), and the script silently does nothing.
- Its test passes the fake from `scripts/test/fake-shell.ts` to `main`, once for each form of the arguments (wrong ones too), and to each function that decides something (which way to go, when to stop).
- What it changes only while it runs, it undoes in a `finally`. So that this also runs after Ctrl-C, an empty handler for `SIGINT` and `SIGTERM` under `import.meta.main` lets the running command, which Ctrl-C reaches too, stop first, as in `scripts/bundle-size.ts`.
