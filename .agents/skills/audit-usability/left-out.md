# What was left out

First read `.agents/project/audit-usability/left-out.md` in the root of the project, if it exists: it says what was left out there beyond this page.

What the references of the criteria ([general](../criteria/usability.md) and [stack](../criteria/stack/usability.md)) hold that isn't in them, and why.

[Where rules go](../working-rules/where-rules-go.md#leaving-a-rule-out-of-an-audit) says which reasons count for the project's document on the UI. What another reference asks is in the criteria when someone who uses the app misreads, misses, can't find or does something by mistake when it is broken, and two people who look would agree that it is.

## The UI document

- **Names, focus, live regions, reduced motion, `aria-disabled`**: `audit-accessibility` (4.1.2, M1, M4, M7, M5). **Esc**: B25 of `audit-bugs`.

## Apple's Human Interface Guidelines

Read on 2026-12-25. Left out as a whole: what only a native app has (tab bars, widgets, haptics, Dynamic Type, Siri, Live Activities), Liquid Glass and other matters of Apple's own look, and the other platforms.

- **28 × 28pt as the least size of a control**: U15 asks for 44, the size that Apple gives as the default.
- **12 and 24pt of space around controls**: a control of 44px holds most of that space in itself. What lies too close to something that destroys is U17.
- **17pt as the size of text**: the least size is U27, and the rest is the project's choice.
- **Larger text, contrast, voice control, alternatives to gestures**: `audit-accessibility`.

## Material Design

- **48 × 48dp for touch**: U15 asks for 44.
- **4 to 10 seconds for a notice**: the lower end is in U48. The upper end isn't, since a notice may stay longer while it is of use.

## Nielsen's heuristics

- **N2, the words of the people who use it**: U2 and U5.
- **N7, shortcuts for experts**: features that don't exist are no finding. Those that exist are U57 and U58.
- **N10, help and documentation**: what an empty screen or a hint leaves unclear is U45.

## Left to the others

- **The keyboard, screen readers, contrast, zoom, larger text, motion, phones held sideways**: `audit-accessibility`.
- **A control that does nothing, or does the wrong thing, for everybody; what is laid on text by measuring; whether a notice is true**: `audit-bugs` (B30, B43 to B46, B51).
- **How long a wait is, and how smoothly thousands of entries scroll**: `audit-performance`. What is shown meanwhile is U39 to U44.
- **Whether README and the other documents can be followed**: `audit-docs`.
- **What the build is made for (`target`, `lib`)**: A49 of `audit-architecture`. What it uses beyond that is U70.
