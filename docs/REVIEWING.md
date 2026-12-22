# Reviewing a change

Before opening a pull request, check the whole diff against [AGENTS.md](../AGENTS.md), the rules in `docs/` that it touches, and the lists below.

## Tests

Check each changed test against the [rules for tests](TESTING.md). Then look for gaps:

- Every branch the change adds or alters (each `if`, early return, `catch`, status code) has a test that fails when it's removed.
- Edge values: empty, one, the limit, one over the limit, missing fields, duplicates.
- Failure paths: network errors, 400/401/409/5xx, IndexedDB write failures, storage blocked.
- Timing: what happens while something is pending, and when it is repeated or arrives out of order.
- Other tabs and old versions, when the change touches stored data, channels or the API.
- UI: keyboard use, focus after the action, what screen readers announce, both themes where colors are measured against fixed values, and both widths where the layout differs.

And for each test:

- No other test fails for the same reason, apart from a caller's check of the wiring.
- Its name says the behavior, and the body checks exactly that.
- It uses the existing helpers in the `test/` folders ([Where code goes](ARCHITECTURE.md#where-code-goes)) instead of a new local one or a retyped formula.

### Checking that a test catches a break

To check that a new test fails when the code it covers is broken, as [Any test](TESTING.md#any-test) asks, break the code on purpose with `scripts/break-check.ts`. It replaces the one occurrence of a string in a file, runs the tests you name, and puts the file back:

```console
$ node scripts/break-check.ts shared/memo.ts "existing.has(memo.categoryId)" "true" shared/memo.test.ts
```

- When the string or its replacement starts with `-`, put `--` before the arguments.
- For several breaks, list them in a JSON file and pass it with `--list`; `--help` shows the file's shape.
- A break that keeps the tests from running, such as one that doesn't parse, is reported as not run, not as caught: keep each break valid code.
- Run it in a copy of the project, such as a git worktree: a running dev server reloads the broken file.

## Code

Apply each item to the changed code and to the code right around it:

- File boundaries: each file holds one concern, and code sits in the file its concern belongs to.
- Folders: each file sits where [Where code goes](ARCHITECTURE.md#where-code-goes) puts it.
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

Built file names differ between builds, so a few bytes of difference is noise. Give the reason for the growth in the pull request.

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
- Text follows every rule it touches, not only [Language](CODE.md#language), [Comments](CODE.md#comments) and [Text](UI.md#text): rules about text sit in other sections too.

### Where text goes

Each kind of text has one place. When a rule or a reason would sit in two, keep it in the place below and link to it from the other.

- README: what Meep is, the entry for people who use it and self-host it.
- `docs/`: the project rules and criteria a developer needs. A line belongs there only when a change somewhere else in the code would need it and couldn't find it in the code it touches.
  - Choose the document by who needs the line, and when: CONTRIBUTING.md for what every contributor needs (setup, the local servers and data, commits and pull requests); CODE.md, UI.md, TESTING.md, ARCHITECTURE.md or DEPENDENCIES.md for what a kind of change needs while it is written; REVIEWING.md for what is checked once the change is done.
  - What holds at one place (one module, one constant, one component, one test helper) goes in a comment there.
  - What a reader finds by looking stays out: a name, a path, a value in a config file, what a command prints or its `--help` shows.
  - Before adding a line, fold it into an existing one where it can be.
- AGENTS.md: the entry an agent reads on every turn: only the rules that break things if missed on any change, and one line per document saying which kind of change calls for it.
- The work-issue skill: only how the agent's work proceeds; it points at `docs/` for the rules instead of stating them. What only the skill's agent does, such as locking its worktree, goes in the skill at the step where it does it; what anyone may do, such as cleaning up the local D1, stays in `docs/`.
- Code comments: the reason or deliberate choice that holds only at that place, which names and types can't give.

Each record of the work has its place too:

- The commit message: what changed.
- The pull request body: why, the measurements, and the decisions for the reviewer.
- An issue: work not done yet, standing on its own: what is wrong, where, how it was found, and a proposal. It has one label: `bug` for something broken, `documentation` for a change only to `docs/`, AGENTS.md or the skill's text, `enhancement` for anything else.
- An issue comment: what a later reader of the issue needs: decisions, measurements, surprises, and what was deferred.

Comments and commit messages stand on their own: point only at files in the repository.

## Smoke-testing how agents work

Before merging a pull request that changes the [`work-issue`](../.agents/skills/work-issue/SKILL.md) skill or its scripts, AGENTS.md or `docs/`, the maintainer, or an agent session working with them, runs the skill once as new work on a small open issue whose work passes through the changed steps, then as a follow-up on the pull request it opens:

- The agent's own worktree starts from `origin/main` and holds main's copies, so tell it to read the skill, AGENTS.md and `docs/` from the pull request's worktree, and to run the skill's scripts by their path there. Only when the pull request changes `scripts/`, which run inside the agent's own worktree, start the work from the pull request's branch. Tell the agent nothing else the changed text should tell it.
- Check that every command runs as written, the agent opens the documents the change points at and follows each changed step, and its report names no step that was unclear or failed.
- Post the result as a comment on the pull request.
