# Reviewing a change

Before opening a pull request, check the whole diff against the sections of [AGENTS.md](../AGENTS.md) it touches, and against the lists below.

## Tests

Check each changed test against the [rules for tests](../AGENTS.md#tests). Then look for gaps:

- Every branch the change adds or alters (each `if`, early return, `catch`, status code) has a test that fails when it's removed.
- Edge values: empty, one, the limit, one over the limit, missing fields, duplicates.
- Failure paths: network errors, 400/401/409/5xx, IndexedDB write failures, storage blocked.
- Timing: what happens while something is pending, and when it is repeated or arrives out of order.
- Other tabs and old versions, when the change touches stored data, channels or the API.
- UI: keyboard use, focus after the action, what screen readers announce, both themes where colors are measured against fixed values, and both widths where the layout differs.

And for each test:

- No other test fails for the same reason, apart from a caller's check of the wiring.
- Its name says the behavior, and the body checks exactly that.
- It uses the existing helpers instead of a new local one.

### Checking that a test catches a break

To check that a new test fails when the code it covers is broken, as [AGENTS.md](../AGENTS.md#any-test) asks, break the code on purpose with `scripts/break-check.ts`. It replaces the one occurrence of a string in a file, runs the tests you name, reports whether they failed, and puts the file back:

```console
$ node scripts/break-check.ts shared/memo.ts "existing.has(memo.categoryId)" "true" shared/memo.test.ts
```

- When the string or its replacement starts with `-`, put `--` before the arguments.
- For several breaks, list them in a JSON file and pass it with `--list`; `node scripts/break-check.ts --help` shows the file's shape. It tries each break in turn and prints a line for each: caught (with the failing tests), not caught, or not run (with the reason).
- A break that keeps the tests from running, such as one that doesn't parse, is reported as not run, not as caught: keep each break valid code.
- Run it in a copy of the project, such as a git worktree: a running dev server reloads the broken file.

## Code

Apply each item to the changed code and to the code right around it:

- File boundaries: each file holds one concern, and code sits in the file its concern belongs to.
- Folders: a file sits with the files of its feature or concern (`src/lib/memos/card/`, `src/lib/images/viewer/`, `src/lib/focus/`); shared UI parts go in `src/lib/ui/`, and small helpers that belong to no one feature stay directly in `src/lib/`. A folder gets subfolders when it grows separate groups of files, and no subfolder is made for a single file.
- Existing patterns: new code follows them and uses the existing helpers instead of adding parallel ones.
- Class size: a class has one responsibility; split one that grew several, and merge one too thin to stand alone.
- Function size: a function or component does one thing at one level of detail; split long ones, inline ones that only rename a call.
- Names of constants, variables, functions, classes and files say what the thing is or does, and use the same words as elsewhere for the same thing.
- Definition order: constants and helpers come before the code that uses them, and related definitions sit together, as in the neighboring files.
- Comments: none that restate the code; every non-obvious reason or deliberate choice has one.
- Magic numbers and strings: name them, or take them from the existing constants.
- Types: as narrow as the values allow (unions and literal types over `string`), no `any` or needless casts, and a named type for a concept used in several places.
- Public and private: export only what other code uses, not a function that only its test calls; keep class members private unless callers need them.
- Duplication: the same logic, value or markup in more than one place.
- Dead code: unused exports, variables, parameters, props, CSS classes and branches.
- Deep nesting; return early.
- Long parameter lists, or boolean parameters that switch behavior.
- Feature envy: code that mostly works on another module's data belongs there.
- Primitive obsession: a bare string or number standing for a concept that has a type or helper.
- Needless abstraction: a wrapper, option or layer with one caller and no reason.
- Inconsistency: similar code that does the same thing in a different way.

### Comparing the app's size

Keep the app's JS and CSS small, without a fixed limit. When a change ships more code, compare the gzip size before and after it:

```console
$ node scripts/bundle-size.ts origin/main   # builds origin/main in a temporary worktree
$ node scripts/bundle-size.ts               # builds your working tree
```

The total leaves out the service worker and WebAssembly, which are listed on their own. Built file names differ between builds, so a few bytes of difference is noise. Give the reason for the growth in the pull request.

Cut size only where the code stays as simple: no hand-kept lists, no reliance on a tool's internals, no hand-written code in place of a library.

## Docs and wording

Apply each item to the text the change adds or alters: README, `docs/`, AGENTS.md, code comments, test names and UI text. Then search for every other mention of what changed, and update what no longer holds.

For each section the change adds or alters, and the document around it:

- Flow: the sections come in the order a reader needs them, and each follows from the one before.
- Size: each section covers one topic; split one that covers several, and merge one too small to stand alone.
- Titles: each heading names what the section holds, in the style of the other headings.

For the text within a section:

- Flow: sentences and bullets follow in the order the reader needs them.
- Length: each sentence carries one idea, and is short enough to read once; split long ones.
- Wording: plain, exact words, the same term for the same thing, and spelling in American English.
- Lists: separate items, steps and choices go in bullets or numbered steps; text that reads as one flow stays prose. No code blocks inside ordered lists.

For the content:

- Accurate: each statement matches the code as it is now, including names, paths and commands.
- Consistent with the rest of the docs: the same terms, heading style and table style.
- Nothing repeated across sections or documents; link instead.
- Links point at the most specific heading, and they all resolve.
- Every sentence tells the reader something they can act on or need to know; cut the rest.
- Text follows every section of AGENTS.md it touches, not only Language, Comments and UI text: rules about text sit in other sections too.
