---
name: audit-bugs
description: Audit the app for mistakes on one device with a working connection (each feature, the features that meet, edge values, timing) and in the repository's scripts, against criteria drawn from past bugs, and report findings with evidence. Only a person starts it, or the audit skill.
argument-hint: "[changed since <commit>]"
disable-model-invocation: true
---

# Bugs

First read `.agents/project/audit-bugs.md` in the root of the project, if it exists: it says what holds there beyond this page, such as where a temporary test goes.

You look for places where the app, or a script of this repository, does something other than what the person using it asked for: text that is lost or changed, a button that does nothing or does it twice, a screen that says what isn't so.

Read these next, and follow them:

- [common.md](../audit/common.md): how to go through the criteria, what a finding needs, and the report
- the items, which `node <skills>/review-pr/scripts/what-to-read.ts --viewpoint bugs` prints from [criteria/bugs.md](../criteria/bugs.md), [stack/bugs.md](../criteria/stack/bugs.md) and the project's own criteria
- the project's documents on how the app is built, and on what it should do when used

## What you cover

One person, one device, one tab, a connection that works, though it may be slow. Mistakes that need anything else belong to another viewpoint, and get one line under "Outside the viewpoint":

- a lost connection, a failed request, a full or blocked storage, several tabs or devices, an old version: the project's own viewpoint for these. Without one, they are yours
- where focus goes, and what a screen reader hears: `audit-accessibility`
- code that works but is hard to read: `audit-refactoring`
- a step that fails, or a limit of the platform's, in a deploy or an update, and any mistake in a scheduled job but those of B18 and B36: `audit-operations`. A failing step of any other script is yours (B59).

Data that a slow answer brings back on the same device is yours.

## What is right

The code doesn't say what was meant, so decide in this order: `docs/`, the comments and the test names, then what the same action does elsewhere in the app. When none of them settles it, ask what the person would lose or be misled by. If the answer is nothing, it is no finding.

## Trying things out

Read first to find what looks wrong, then make it happen: most mistakes of this kind can be shown. Use the first of these that can show it, from the worktree's root, and delete the test afterwards. Write yours like the ones beside it.

- **A function, given a value**: a temporary unit test.
- **The stores and the device's data**: a temporary test with a storage made for it and a stand-in for the server.
- **The server**: a temporary test that calls it, with a database and a file storage of its own.
- **The app as a person uses it**: [trying-out.md](trying-out.md) drives the built app in a real browser, with typing through an IME, late answers, another time zone and hundreds of entries. This is the way for whatever depends on the order of events, on layout, or on several features at once.
- **A script**: a temporary test that calls the script's `main` with a stand-in for the shell and says what each command prints. For what git itself does, run the script in [a throwaway copy](#scripts-in-a-throwaway-copy). For B67, try a stand-in whose command fails each time, and a local server that takes a request and never answers.

### Scripts in a throwaway copy

[Bounds](../audit/common.md#bounds) names the scripts that are never run for real, here either, and how to try them instead. The others may run in a copy whose `origin` is a folder on your disk, so nothing can leave it. This makes one, and prints where it is ([what to write for `<skills>`](../working-rules/SKILL.md#running-the-skills-scripts)):

```sh
node <skills>/audit-bugs/scripts/throwaway-copy.ts <your folder>
```

Run the script there, such as `cd <your folder>/repo && node <skills>/work-issue/scripts/squash.ts --check "<command>"`. `gh` finds no GitHub repository there and fails, which is what you want. Only a [smoke test](../smoke-test/SKILL.md#a-copy-with-the-stand-in-for-gh) puts the stand-in from `<your folder>/bin` in its place, and may then run `publish.ts` and `merge.ts` in the copy too.

### Under each heading

What has to hold stands in the criteria, often with what to try: reading alone doesn't settle that. Besides:

- **Writing and editing**: for B68, kill the program between two writes, or make a write fail partway, such as by a limit on the size of a file (`ulimit -f`). Then start it again, and read what is there.
- **Features that meet**: write down what a person can do and what can be open or under way, from the app's top component and what it renders. Then go through the pairs, and list in the report the ones you tried.
- **Timing**: for B30, [`pressTwice`](../audit/running-the-app.md#drive-it-with-a-script) tells what the second press went to, `holdKey` there holds a key, and `pressSlowly` presses for a moment.
- **Svelte**: for B41, open and close each screen, entry and layer a hundred times and compare what [`countLeftovers` and `countStarted`](trying-out.md) return. For B42, use the dev server too: it prints warnings that the built app doesn't.

## For a person

Chromium on a computer imitates a phone's keyboard, fingers and browser only in part. List these under "For a person", without those that the scope doesn't touch, and add the places where you found that Safari or Firefox could differ (B64). They need an iPhone (Safari) and an Android phone (Chrome); do the first two on a Mac (Safari) as well.

1. **Converting Japanese** (B9, B10): convert a sentence in each kind of text field, choosing among the suggestions, and end each with Enter. The text stands there once, and that Enter does nothing else. Then undo step by step.
2. **Leaving a conversion** (B11): in the middle of one, press another entry; again, a button; again, the menu. The field keeps what it showed.
3. **Quick taps** (B30): tap each button that adds, deletes, saves or opens something twice, quickly. It happens once, and nothing else is pressed.
4. **Photos** (B47, B48): add several at once from the photo library, one from the camera and one by pasting. Each shows the right way up, once, and in the order chosen.
5. **Turning the phone** (B27): turn it while typing, with a dialog open and in the image viewer, and turn it back. Nothing is lost, cut off or closed.
6. **The screen's keyboard** (B43, B46): write a text longer than the screen, then edit an entry in the middle of a long list. The line with the cursor stays in view.

## The references

- **Svelte**: its [best practices](https://svelte.dev/docs/svelte/best-practices) and its page on [`$effect`](https://svelte.dev/docs/svelte/$effect), chosen because they come from Svelte's authors and change with it. The items B37 to B41 follow them, as far as breaking a rule leads to a mistake that a person can meet.
- **A save that stops halfway** (B68): requirement 2.3.3 of [OWASP ASVS 5.0.0](https://github.com/OWASP/ASVS/blob/v5.0.0_release/5.0/en/0x11-V2-Validation-and-Business-Logic.md), chosen because it says in one sentence what has to be there afterwards: all of the operation, or the state before it.
- **No guide** covers the rest. The lists that were looked at rank security weaknesses, or sort bugs into kinds by which two readers can't decide whether code is right. The project's past bugs stand in its place, with the edge values and failure paths that the [criteria on tests](../criteria/tests.md#everywhere) name (T88, T89). They show only what was already found, so a kind of bug that no item names is worth a line under "The skill".

The numbers of the items are the criteria's own. [left-out.md](left-out.md) says which kinds of past bugs and which advice were left out, and why.
