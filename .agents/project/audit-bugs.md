# Bugs: Meep

What holds here beyond the [audit-bugs](../skills/audit-bugs/SKILL.md) skill, by its headings. Meep's own criteria are in [criteria/bugs.md](criteria/bugs.md), and what was left out is in [left-out.md](audit-bugs/left-out.md). The examples for trying things out in the app are in [trying-out.md](audit-bugs/trying-out.md). The documents to read first are [ARCHITECTURE.md](../../docs/ARCHITECTURE.md) and [UI.md](../../docs/UI.md).

## What you cover

A lost connection, a failed request, a full or blocked storage, several tabs or devices and an old version belong to `audit-sync`.

## What is right

The comments and the test names are in Japanese, and the test names are written as rules.

## Trying things out

[TESTING.md](../../docs/TESTING.md) says what each kind of test can do. Yours are these, and the first three run with `npx vitest run --reporter=default <file>`:

- **A function, given a value**: `src/audit-bugs.test.ts`, or `src/audit-bugs.svelte.test.ts` for a file with runes. When the function's file loads the device's storage (`shared/db.ts`), as that of `imageFileName` does, use the next name.
- **The stores and the device's data**: `src/audit-bugs.integration.test.ts`. It uses an IndexedDB made for the test; the fakes for the server are in `shared/test/`.
- **The server**: `worker/audit-bugs.integration.test.ts`. It has a D1 and R2 of its own.
- **A script**: `scripts/audit-bugs.test.ts`, with `fakeShell` from `scripts/test/fake-shell.ts`.

### Under each heading

**Features that meet**: the top component is `src/App.svelte`.

## For a person

- **Converting Japanese**: the kinds of text field are the composer, a card and a category's name.
- **Leaving a conversion**: the entry to press is a card.
- **Quick taps**: only on the buttons that remove or restore one thing after another (「×」 and 「復元」), taps 200 ms or more apart count as two.
- **The screen's keyboard**: the text is a memo, and the entry a card.

## The references

The past bugs are this repository's issues with the label `bug`.
