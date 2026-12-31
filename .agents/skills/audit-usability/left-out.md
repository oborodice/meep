# What was left out

What the references of the criteria ([general](../../criteria/usability.md), [stack](../../criteria/stack/usability.md) and [project](../../criteria/project/usability.md)) hold that isn't in them, and why.

[Auditing the whole codebase](../../../docs/REVIEWING.md#auditing-the-whole-codebase) says which reasons count for UI.md. What another reference asks is in the criteria when someone who uses the app misreads, misses, can't find or does something by mistake when it is broken, and two people who look would agree that it is.

## UI.md

- **The brand color in two places**: A30 of `audit-architecture`. **Icons by the path of their import, `ease-[ease-out]`**: C78 of `audit-refactoring`. **`text-*` on `.input` and `.btn-sm`**: C61 there.
- **Contrast, names, focus, live regions, reduced motion, `aria-disabled`**: `audit-accessibility` (1.4.3, 4.1.2, M1, M4, M7, M5). **Esc**: B25 of `audit-bugs`.
- **Memo bodies as text, no `maxlength` on fields**: `audit-security` (1.1.2) and `audit-bugs` (B6).
- **Dates with `LOCALE`, `IconButton`, `(pointer: fine)` as the only way to tell devices apart**: A26 of `audit-architecture`. What a person sees of them is U10, U12 and U30.

## Apple's Human Interface Guidelines

Read on 2026-12-25. Left out as a whole: what only a native app has (tab bars, widgets, haptics, Dynamic Type, Siri, Live Activities), Liquid Glass and other matters of Apple's own look, and the other platforms.

- **28 × 28pt as the least size of a control**: UI.md asks for 44, the size that Apple gives as the default.
- **12 and 24pt of space around controls**: a control of 44px holds most of that space in itself. What lies too close to something that destroys is U17.
- **17pt as the size of text**: UI.md decided on 16px. The least size is U27.
- **Larger text, contrast, voice control, alternatives to gestures**: `audit-accessibility`.
- **A Clear button in text fields**: a feature that doesn't exist, and undoing a memo's text does.

## Material Design

- **48 × 48dp for touch**: `src/app.css` says why the app stays with 44.
- **Its shapes, colors, type scale and components**: the app has daisyUI's.
- **4 to 10 seconds for a notice**: the lower end is in U48. The upper end isn't, since a notice may stay longer while it is of use.

## Nielsen's heuristics

- **N2, the words of the people who use it**: U2 and U5.
- **N7, shortcuts for experts**: features that don't exist are no finding. Those that exist are U57 and U58.
- **N10, help and documentation**: there is no help page, and nobody but the owner uses a Meep. What an empty screen or a hint leaves unclear is U45.

## Left to the others

- **The keyboard, screen readers, contrast, zoom, larger text, motion, phones held sideways**: `audit-accessibility`.
- **A control that does nothing, or does the wrong thing, for everybody; what is laid on text by measuring; whether a notice is true**: `audit-bugs` (B30, B43 to B46, B51).
- **Whether something is lost, sent twice or undone; whether a notice about sync is true**: `audit-sync`.
- **How long a wait is, and how smoothly thousands of memos scroll**: `audit-performance`. What is shown meanwhile is U39 to U44.
- **Whether README and INSTALL.md can be followed**: `audit-docs`.
- **What the build is made for (`target`, `lib`)**: A49 of `audit-architecture`. What it uses beyond that is U70.
