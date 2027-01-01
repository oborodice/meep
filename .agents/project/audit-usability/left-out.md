# What was left out: Meep

What was left out here beyond [What was left out](../../skills/audit-usability/left-out.md), by its headings, and why.

## The UI document

It is [UI.md](../../../docs/UI.md).

- **The brand color in two places**: A30 of `audit-architecture`. **`text-*` on `.input` and `.btn-sm`**: C61 of `audit-refactoring`.
- **No `maxlength` on fields**: `audit-bugs` (B6).
- **Dates with `LOCALE`, `IconButton`, `(pointer: fine)` as the only way to tell devices apart**: A26 of `audit-architecture`. What a person sees of them is U10, U12 and U30.

## Apple's Human Interface Guidelines

- **17pt as the size of text**: UI.md decided on 16px.
- **A Clear button in text fields**: a feature that doesn't exist, and undoing a memo's text does.

## Material Design

- **48 × 48dp for touch**: UI.md asks for 44, and `src/app.css` says why the app stays with it.
- **Its shapes, colors, type scale and components**: the app has daisyUI's.

## Nielsen's heuristics

- **N10, help and documentation**: there is no help page, and nobody but the owner uses a Meep.

## Left to the others

- **Whether something is lost, sent twice or undone; whether a notice about sync is true**: `audit-sync`.
