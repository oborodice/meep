# Criteria left out

What [WCAG 2.2](https://www.w3.org/TR/WCAG22/) asks at levels A and AA that isn't in the criteria ([general](../../criteria/accessibility.md), [stack](../../criteria/stack/accessibility.md) and [project](../../criteria/project/accessibility.md)), and why. Level AAA is left out as a whole: W3C itself doesn't recommend asking it of a whole site. The one thing `docs/UI.md` takes from it, reduced motion, is item M7.

A success criterion is among them when the app can meet or break it today.

- **1.2.1, 1.2.2, 1.2.3, 1.2.4, 1.2.5**: there is no video and no audio, and a memo can't hold any.
- **1.4.2**: nothing makes a sound.
- **1.4.5**: the app draws no words as a picture. What is written in a photo is the owner's own.
- **2.4.5**: the few screens are all in the one menu that every screen has. A second way to find a page helps where there are too many to list.
- **2.5.4**: nothing reacts to moving the device.
- **3.2.6**: there is no help to find, neither a contact nor a help page.
- **3.3.4**: `audit-usability` asks it of every change, not only of deletions (U52), and what the question says (U7).
- **3.3.7**: no process has a second step that could ask again for what was entered. Signing in again asks for the passphrase on purpose.

Meep's own rules on two keys are left to `audit-bugs`: which layer Esc closes (B25), and the Enter or Esc that ends composing Japanese (B9).

4.1.1 (Parsing) is no longer part of WCAG 2.2.
