# What was left out

First read `.agents/project/audit-usability/left-out.md` in the root of the project, if it exists: it says what was left out there beyond this page.

What the references of the criteria ([general](../criteria/usability.md) and [stack](../criteria/stack/usability.md)) hold that isn't in them, and why.

[Where rules go](../working-rules/where-rules-go.md#leaving-a-rule-out-of-an-audit) says which reasons count for the project's document on the UI. What another reference asks is in the criteria when someone who uses the app misreads, misses, can't find or does something by mistake when it is broken, and two people who look would agree that it is.

## The UI document

- **Names, focus, live regions, reduced motion, `aria-disabled`**: `audit-accessibility` (4.1.2, M1, M4, M7, M5). **Esc**: B25 of `audit-bugs`.

## Apple's Human Interface Guidelines

Read on 2026-12-25 and 2027-01-02, 28 pages, 11 of them in part. Not read were, among others, those on searching, offering help, drag and drop, keyboards, toolbars and notifications. Left out as a whole: what only a native app has (tab bars, widgets, haptics, Dynamic Type, Siri, Live Activities), Liquid Glass and other matters of Apple's own look, and the other platforms.

- **28 × 28pt as the least size of a control**: U15 asks for 44, as the page on buttons does.
- **12 and 24pt of space around controls**: a control of 44px holds most of that space in itself. What lies too close to something that destroys is U17.
- **17pt as the size of text**: the least size is U27, and the rest is the project's choice.
- **No red on a destructive button that the person chose on purpose, and no "Cancel" as the default button**: U54 asks for the opposite of both, so that Enter or a hasty tap destroys nothing.
- **A sign that something was done only where it is important**: U51 asks it of each action, as N1 does.
- **How far a wait is, or how long it lasts**: an app often can't know. That it goes on is U40 and U41, and that one can leave it U41.
- **Only one thing over the page at a time**: U49 for notices, B25 of `audit-bugs` for layers.
- **Few settings, and none that the system has too**: which settings there are is the project's decision.
- **White pictures softened in the dark theme**: a matter of looks. That a picture can be told from what is around it is U29.
- **Larger text, contrast, voice control, alternatives to gestures, checking what is typed**: `audit-accessibility`.

## Material Design

- **As a guide for the criteria**: it covers the same part as Apple's guidelines, and its pages can't be read without a browser.
- **48 × 48dp for touch**: U15 asks for 44.

## Nielsen's heuristics

- **N1, that something changed or went away elsewhere, such as on another device**: whether that is told is the project's decision, since it may cost more notices than it is worth.
- **N2, the words of the people who use it**: U2 and U5.
- **N7, shortcuts for experts**: features that don't exist are no finding. Those that exist are U57 and U58.
- **N10, help and documentation**: what an empty screen or a hint leaves unclear is U45.

## Left to the others

- **The keyboard, screen readers, contrast, zoom, larger text, motion, phones held sideways**: `audit-accessibility`.
- **A control that does nothing, or does the wrong thing, for everybody; what is laid on text by measuring; whether a notice is true**: `audit-bugs` (B30, B43 to B46, B51).
- **How long a wait is, and how smoothly thousands of entries scroll**: `audit-performance`. What is shown meanwhile is U39 to U44.
- **Whether README and the other documents can be followed**: `audit-docs`.
- **What the build is made for (`target`, `lib`)**: A49 of `audit-architecture`. What it uses beyond that is U70.
