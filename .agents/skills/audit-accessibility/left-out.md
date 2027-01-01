# Criteria left out

First read `.agents/project/audit-accessibility/left-out.md` in the root of the project, if it exists: it says what was left out there beyond this page.

What [WCAG 2.2](https://www.w3.org/TR/WCAG22/) asks at levels A and AA that isn't in the criteria ([general](../criteria/accessibility.md) and [stack](../criteria/stack/accessibility.md)), and why. Level AAA is left out as a whole: W3C itself doesn't recommend asking it of a whole site. The one thing that the criteria take from it, reduced motion, is item M7.

- **1.2.1 to 1.2.5, 1.4.2, 1.4.5, 2.4.5, 2.5.4, 3.2.6, 3.3.7**: many apps can neither meet nor break them today. One that has video or audio, sound that starts by itself, words drawn as a picture, more screens than one menu holds, something that reacts to moving the device, help, or a process of several steps needs the success criterion for it among its own criteria.
- **3.3.4**: `audit-usability` asks it of every change, not only of deletions (U52), and what the question says (U7).

Two keys are left to `audit-bugs`: which layer Esc closes (B25), and the Enter or Esc that ends a conversion (B9).

4.1.1 (Parsing) is no longer part of WCAG 2.2.
