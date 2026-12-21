# Docs and wording review

Apply every item to the text in the repository that the change adds or alters: README, `docs/`, AGENTS.md, code comments, test names and UI text. Then search for every other mention of what changed, and update what no longer holds.

## Sections

Check every section the change adds or alters, and the document around it.

- Flow: the sections come in the order a reader needs them, and each follows from the one before.
- Size: each section covers one topic; split one that covers several, and merge one too small to stand alone.
- Titles: each heading names what the section holds, in the style of the other headings.

## Text within a section

- Flow: sentences and bullets follow in the order the reader needs them.
- Length: each sentence carries one idea, and is short enough to read once; split long ones.
- Wording: plain, exact words, the same term for the same thing, and spelling in American English.
- Lists: separate items, steps and choices go in bullets or numbered steps; text that reads as one flow stays prose. No code blocks inside ordered lists.

## Content

- Accurate: each statement matches the code as it is now, including names, paths and commands.
- Consistent with the rest of the docs: the same terms, heading style and table style.
- Nothing repeated across sections or documents; link instead.
- Links point at the most specific heading, and they all resolve.
- Every sentence tells the reader something they can act on or need to know; cut the rest.
- Text follows every section of AGENTS.md it touches, not only Language, Comments and UI text: rules about text sit in other sections too.
