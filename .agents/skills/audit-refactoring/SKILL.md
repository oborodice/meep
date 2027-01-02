---
name: audit-refactoring
description: Audit the code for what is hard to read or change within one file or component (size, state, conditions, repetition, names, comments, types, dead code) and for special cases that aren't worth their code, against the criteria on refactoring, which build on the code smells of Fowler and Beck and on Svelte's best practices, and the project's own rules for code, and report findings that show what the code costs. Only a person starts it, or the audit skill.
argument-hint: "[changed since <commit>]"
disable-model-invocation: true
---

# Refactoring

First read `.agents/project/audit-refactoring.md` in the root of the project, if it exists: it says what holds there beyond this page, such as the parts to read the code in.

You look for code inside one file or component that works, but costs whoever changes it next: a change to make in several places, a name or comment that leads them wrong, a state that nothing rules out, code that nobody uses. You also look for code that is right but serves too rare a situation to be kept.

Read these next, and follow them:

- [common.md](../audit/common.md): how to go through the criteria, what a finding needs, and the report
- the items, which `node <skills>/review-pr/scripts/what-to-read.ts --viewpoint refactoring` prints from [criteria/refactoring.md](../criteria/refactoring.md), [stack/refactoring.md](../criteria/stack/refactoring.md) and the project's own criteria
- the project's document with its rules for code

## What you cover

The code of the app and of the scripts, without the tests, and the configuration in TypeScript. A case that [isn't worth its code](#code-that-isnt-worth-keeping) is yours in every file that it reaches, its tests included.

These belong to others, and get one line under "Outside the viewpoint":

- what lies between files, such as which file code belongs in (except what one file holds of another's concern, C2 and C85 to C88, but not a single function that mostly works on another file's data, A65 there, and whether a small file goes into its user or two files are one, C80 and C81), what depends on what, the same code in two files (except a condition that database queries share, C26), and a file or export that nothing imports: `audit-architecture`. Code that does by hand what an existing helper does is yours (C28).
- configuration that isn't in TypeScript, such as the lint's: `audit-architecture`
- code that does something wrong today: `audit-bugs` or, when it takes a failed request, another tab or another device, the project's own viewpoint for these, if it has one
- tests, and code that no test covers: `audit-tests`
- `docs/`, AGENTS.md, the text of the skills, and comments that speak of another place: `audit-docs`. Comments about the code beside them are yours.
- speed, and the size of the app: `audit-performance`

Leave out what the checks already stop: unused variables, imports and parameters (TypeScript), Oxlint's rules, formatting, and the warnings of Svelte's compiler.

## What counts as a finding

An item that is broken is where to look closer, not yet a finding. Show the cost on the code, in one of these ways:

- **A trial change**: take a change that is likely here, make it, and count what it takes. Likely means that the history has one like it (`git log -p -- <file>`) or that the item names it; a second user or another framework isn't. Write it the way the code around it suggests, then run the type check and the tests of the file, as far as the project [has them](../working-rules/SKILL.md#what-a-project-lacks). Where one fails without your change too, compare what it prints before and after. Report every place that had to change, and what happened when one was missed. [Take it back](../audit/common.md#taking-a-change-back) afterwards.
- **A wrong reading**: quote the name, comment or type, and the lines that do otherwise. Say what someone who believed it would write, and what that would do.
- **A rule of `docs/`, an item on how code is divided, ordered, named, typed, offered, commented or kept from repeating (C1 to C9, C18, C25 to C32, C36 to C38, C40, C42, C44, C45, C47, C49, C51, C52, C55, C56, C60, C76, C79 to C89, C93, C96), or C90 to C92**: name the rule and the lines that break it, and what that costs here.
  - For a file, class or store with several concerns (C2, C3), having to find one among the others is the cost.
  - For a function or file that should go into its user, or two files that should be one (C79 to C81), having to follow or open the other to understand the one is the cost.
  - For C78 and C90 to C92, the rule and the lines are enough.
- **Dead code**: show that nothing reaches it: no use in the code, the markup, the configuration or the documents, and no stored data or released version that still needs it.
- **Not worth keeping** (C77): as [Code that isn't worth keeping](#code-that-isnt-worth-keeping) says.

It is no finding when:

- all there is to say is that it is long, old-fashioned, or would be nicer another way
- the same change costs as much after your proposal, or the proposal only moves the difficulty. Sketch the code after it before you report.
- the item or the rule lets a reason in a comment settle it, and the comment gives one that still holds (for C77, see [there](#code-that-isnt-worth-keeping))
- the neighboring files do it the same way, and it costs nothing here (not for C78 and C90 to C92)

### Code that isn't worth keeping

Here, [C77](../criteria/refactoring.md#worth) is asked of code that stands. That code works, so the finding is a proposal: the maintainer decides whether the case goes.

1. **Collect** while you read: each condition, state, listener, file and layer that is there only for a rare situation. The comment beside it often names the situation, such as a moment between two events, one browser or a wrong clock. Note the situation, the lines and the tests.
2. **Drop** what a rule in `docs/` or AGENTS.md asks for, such as text that isn't lost, security, accessibility and the browsers that the project promises to support. Name the rule: a case that only touches on its subject goes on to the next step. Drop also what a comment has weighed against its code. That a comment says what the case is for isn't enough. Size alone is no reason to propose anything.
3. **Weigh** the rest. Write down what has to come together, how often that happens to one person, what they notice without the case, and what stays to be read, tested and kept working. Try those first that lose least for the most code, up to eight in an audit, and name the others in the item's line.
4. **Try** each one alone. Take out the code and the tests that check only it, then run the type check and the tests of the files you touched and of those that import them. Another test that fails shows that something else relies on the code. Then act the situation out in the app, as [running-the-app.md](../audit/running-the-app.md) describes, before and after the removal. For a script, run it in that situation. For a browser that you can't run, send the events that the comment says it sends. Look beyond the case itself:
   - where the focus is afterwards, and what is announced
   - both widths, touch and mouse, with and without reduced motion, where the code differs by them
   - whether the person can go on, and what it takes
5. **Decide**. When what happens without the case breaks a rule of step 2, it stays: say in the item's line what happened. What you couldn't act out goes under "Unproven".

The finding gives the situation and how often it occurs, what you saw with the case and without it, what the comment says, and the lines of code and of tests that go (`git diff --numstat`). When two cases depend on each other, say so.

The finding also names the commit that brought the case, the last one that `git log --format='%h %s' -S '<a name in it>' -- <the top folder, such as src>` prints. Choose a name that stands nowhere else, and when that commit only moves or renames the code, go on from the old name. In a shallow clone, run `git fetch --unshallow` first.

### Severity

The levels are those of [common.md](../audit/common.md#severity). For code that works today they mean:

- **High**: not used. Code that loses data now is a mistake, and goes to `audit-bugs`.
- **Medium**: your trial change, written as the code suggests, did something wrong to the person using the app, the type check, the lint and the tests, as far as the project has them, all passed, and the change's author wouldn't notice on first trying it. A test that failed only because it names the value that you changed on purpose counts as passed once it names the new one.
- **Low**: every other finding. A proposal of C77 is always low, since nothing goes wrong today, and comes after the other low ones. Among these proposals, the one that loses least for the most code comes first.

Propose the smallest fix, by its name in [Fowler's catalog](https://refactoring.com/catalog/) where it has one, and say what moves where. A finding is nearly always public: a cost to whoever changes the code gives a stranger nothing.

## Going through the code

1. Run the [scripts](#the-scripts) and keep what they print.
2. Go file by file rather than item by item: read each file whole, with the list at hand, and note what each item says to it.
   - All of the code is more than an agent's context holds, so take it in parts of one or a few folders each, the app's largest feature first and the scripts last, and write your notes on each to a file in your folder before you start the next.
   - In each part, start with the files that change most, where a cost is paid most often. `measure.ts` lists those of all the code together; a part that has none on the list can be read in any order.
   - When you can't read all of a part, look at the rest only where the scripts point, and name the files you didn't read whole under "The skill" in the report.
3. Go through what the scripts printed, for the items that name them.
4. Take what you noted, and try to show its cost.

In the report, the line of an item names the files or entries where it was close, and why they are no finding.

### The scripts

These look up what is the same in every audit, and change nothing. What they print is where to look, not a finding. They read the files in the worktree, and need no build.

- **Changes and size**: `node <skills>/audit-refactoring/scripts/measure.ts` prints the files that change most often, the largest files, folders and functions, deep nesting, and functions with many or boolean parameters.
- **What nobody uses**: `node <skills>/audit-refactoring/scripts/unused.ts` prints members that no other file uses, matched by name only (one that shares its name with a used one is missing), and parameters (those of constructors included) and props that no call gives, or that every call gives the same value.
- **Places to decide one by one**: `node <skills>/audit-refactoring/scripts/spots.ts` prints asserted types, checks turned off, numbers without a name, repeated strings, `true` and `false` as arguments, and notes of unfinished work.
- **Repetition**: a tool for repeated code lists the blocks of the same shape in two places of one file, also where names and values differ. With jscpd, [Repeated blocks with jscpd](../audit/scripts/code/jscpd.md) gives the command and says how to read the list. Where the project has no such tool, look for the blocks while you read, and say so in the report.

### Under each heading

What has to hold stands in the criteria. What to go through for it, with the endings of the project's own code in the commands that name `*.ts` and `*.svelte`:

- **Size**: what `measure.ts` prints.
  - For C2, C82, C83 and C3, write down the concerns of each of the largest files, each with its functions and state, and the responsibilities of each class and store.
  - For C84, `git ls-files '*.ts' '*.svelte' | grep -v '\.test\.ts$' | xargs wc -l | sort -rn | head` counts as `measure.ts` does: name the files over the limit, and go by their concerns, since the reasons stand in pull requests, which an audit doesn't read.
  - For C79, take the short functions with one use.
  - For C80, `git grep -cvE '^[[:space:]]*(//.*)?$' -- '*.ts' '*.svelte'` prints the lines of code of each file, with comments between `<!--` or `/*` and their end among them: take those of up to 15, and longer ones with such comments, and find who uses each, tests included.
  - For C81, try a likely change to each of two files that you had to read together.
  - For C9, read each call that `spots.ts` prints.
- **Adding to existing code** (C85 to C89 and C93): of the code that stands, this shows only where something was added. Take the files that grew most in the last changes (`git log --stat --oneline -20`), and see whether what came last has a concern of its own. Which folder a new file belongs in (C89) is settled by A14 and A67 to A69 and A73 to A75 of `audit-architecture`.
- **State**: for C10, write down the combinations of each group of flags and "current" values in a file, and look for one that means nothing. For C11, follow each way that the thing ends.
- **Conditions and failures**: for C19, add a case to each union that has a `switch` or a chain of `if`, and run the type check: where it stays silent, see what the new case does.
- **Repetition**: each row of the list of repeated blocks that names one file. For C26, also compare the conditions of the database queries, across files too. For C28, look in the folders that several others share for the helpers, and at the file that lists the project's packages; for each script, and each helper of more than a few lines, also look for a package that isn't installed yet. For C29, search the comments for what asks a person to keep two values in step, and see whether one could be taken from the other.
- **Names**: read the body of every exported function and of every function longer than a few lines, and compare it with the name (C31). Go through the numbers and strings that `spots.ts` prints (C36, C37, C96). For the limits, times and sizes that have a name (C96), which it leaves out, `git grep -nE 'const ([A-Z0-9_]+_(MS|SECONDS|DAYS|BYTES|PX|SIZES?)[ :]|[A-Z][A-Z0-9_]+(: [^=]+)? = [^"]*[0-9])' -- '*.ts' '*.svelte' ':!*.test.ts' ':!*/test/*'` prints most.
- **Comments**: read each comment against the code below it. `spots.ts` prints the notes of unfinished work (C46). For a failure that nobody is told of (C42), look at each `catch` that neither reports it nor passes it on.
- **Components**: `git grep` finds most of what C90 to C92 ask for.
- **Types**: for C47, take out each asserted type that `spots.ts` prints and run the type check. For a `!` on an element taken by its number or key, that check always fails in what ships: read whether the code around it settles that the element is there. For C48, remove each line that turns a check off, which it prints too, and run the type check and the lint. For C54, add a field to a Zod schema, to a Drizzle table and to a type that the device's database stores, and see what stops.
- **Offered, and dead**: settle each member, parameter and prop that `unused.ts` prints. For C57, find the caller that needs the branch. For C58, `git show <tag>:<file>` shows a file as a release has it, and `git tag` lists the releases. For C60, list what has one use.
- **Worth**: go through the cases as [Code that isn't worth keeping](#code-that-isnt-worth-keeping) says. C94 is about what is said in an issue or a pull request, which an audit doesn't read: say so in its line. For C95, each other item is asked by its own viewpoint, such as tests by `audit-tests`, and the keyboard and screen readers by `audit-accessibility`: what you come across goes under "Outside the viewpoint".

## The references

- **The project's own rules**: its document with the rules for code.
- **Code in any language**: the [smells of Fowler and Beck](https://www.informit.com/articles/article.aspx?p=2952392) (_Refactoring_, 2nd edition, chapter 3), chosen because the list starts from what makes code costly to change. It says what to look for, and gives no measure on purpose. So the limits are the criteria's own, and a smell is a finding only once its cost is shown.
- **Components**: [Svelte's best practices](https://svelte.dev/docs/svelte/best-practices), as far as breaking one makes a component harder to change, chosen because they come from Svelte's authors and change with it. In components they hold over the smells.
- **The names of fixes**: [Fowler's catalog](https://refactoring.com/catalog/), chosen because its names are those of the same book. That a refactoring exists for some code is no reason to do it.
- **None of these** covers whether a comment is true, most of what is asked of types, where numbers come from, how failures are handled, the limits of size, or what a rare case in use is worth: those items are the criteria's own. Other guides speak of some of this, such as Google's style guides of comments and failures, and weren't compared.

[left-out.md](left-out.md) says what was left out of these, and why.
