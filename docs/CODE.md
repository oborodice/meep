# Writing code

These rules apply to the code, its comments and the scripts. The rules for tests are in [TESTING.md](TESTING.md), and those for the UI in [UI.md](UI.md).

## Language

- Japanese: code comments, UI text and test names (`describe`, `it`). Write 「サーバ」, not 「サーバー」.
- English: error messages (console, API responses, Zod), README and `docs/`, commit messages, and the text that goes into `openapi.yml` (`summary`, `description`, `.describe`). Don't repeat that text in a Japanese comment.
- Messages that fail a test (thrown by a test or a test helper, or passed to `expect`) are error messages too, so they are English.

## Comments

What a comment holds, and what goes in the pull request body instead, is in [Where text goes](REVIEWING.md#where-text-goes).

- Base the numbers the code sets (limits, timeouts, sizes) on measurements.
- Comments (in tests too) and test names describe a class by what it does, not by its name: a name goes stale when the class changes, and in the app's code Tailwind turns it into CSS ([Conventions](#conventions)).

## Conventions

- Each runtime has its own `tsconfig.json`. Keep Node.js types out of `src/` and `shared/`; a test that needs a Node.js feature takes it with a local type, as `src/test/clock.ts` does for `setImmediate`.
- When Oxfmt splits a `.svelte` closing tag (`</button` and `>`), the line is over 100 characters. Shorten it, e.g. by moving the handler into a named function.
- File names: components in PascalCase (`MemoCard.svelte`), other `.ts` files in kebab-case (`save-image.ts`), test files after the file they test (`MemoCard.browser.test.ts`), and `.svelte.ts` for files that use runes. Import `shared/` as `#shared/…`.
- Svelte: `bind:this` to an object or class property only when the property is `$state` (otherwise the dev build warns `binding_property_non_reactive`). In a class that only reads the element, keep it with `{@attach}` and forget it when it's removed (`link-bubble.svelte.ts`).
- Svelte: removing a component also removes its `<svelte:window>` listeners. Check that no other screen relied on them.
- Key handlers that react to Enter, Esc and the like check `isImeKey(e)` (`src/lib/ime.ts`), not `e.isComposing`: in WebKit the key that commits Japanese input has `isComposing` false.
- Detect "near the viewport" with `observeNear` (`src/lib/near.ts`), not a bare `IntersectionObserver`: browser tests run the app in an iframe, which clips `rootMargin`.
- Tailwind reads every word in `src/` outside the tests (see the `@source` lines in `src/app.css`), comments included, and emits CSS for any word that matches a class or a daisyUI component. When CSS grows without a new class, diff the CSS rules to find the word.
- GitHub Actions are pinned to a commit SHA. `actions/checkout` uses `persist-credentials: false`.
- Every workflow job sets `timeout-minutes` from measured run times, so a hung job fails fast; GitHub's default is 6 hours.

## Scripts

- A procedure that runs the same way every time (commands in a fixed order, values that can be looked up) is a script; AGENTS.md, the skill and `docs/` say when to run it and keep only the steps that need judgment. [Where code goes](ARCHITECTURE.md#where-code-goes) says which folder it goes in.
- TypeScript run with `node`, so the type check, lint and format cover every script. Its entry is an exported `main`: it takes the argument list, a `Shell` (`scripts/shell.ts`) for the commands it runs and anything else it needs from outside, and returns the exit code. `main` reads the arguments with `readArgs` (`scripts/args.ts`). On `--help` or wrong arguments, `readArgs` returns instead of exiting, and `main` returns what `showUsage` gives for its one usage text: it prints the text and gives the exit code (2 for wrong arguments). When `main` stops on an error, it prints why with `printFailure` (`scripts/failure.ts`) and returns its exit code. The script calls `main` with `process.argv.slice(2)` and `realShell` under `if (import.meta.main)`: comparing `process.argv[1]` with the module's path fails through the skill's symlink (`.claude/skills/`), and the script silently does nothing. Its test passes the fake from `scripts/test/fake-shell.ts` to `main`, once for each form of the arguments (wrong ones too), and to each function that decides something (which way to go, when to stop).
