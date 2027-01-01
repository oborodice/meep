# Accessibility: Meep

## With the keyboard alone

- **2.1.2** (Meep): Look also at the image viewer. Only 「サインアウトしています…」 can't be left; it ends by itself.
- **2.4.1** (Meep): The content is the memos, and the widths are the two on either side of 768px.
- **M1** (Meep): The place is the one that [UI.md](../../../docs/UI.md#interaction-and-accessibility) says. Look also at crossing 768px, and at a memo or category that another device deletes.

## What a screen reader is given

- **1.1.1** (Meep): Look at the image that failed to load, the mark on an unsent memo, spinners, and symbols such as `/`, `+` and `↗`, which [UI.md](../../../docs/UI.md#interaction-and-accessibility) wants spelled out.
- **1.3.2** (Meep): Look at notices, bubbles, badges and the viewer's buttons.
- **2.4.4, 2.4.6** (Meep): The entries are memos and categories. Look also at a memo that has only an image or starts with blank lines.
- **2.5.3** (Meep): The name holds the visible text as UI.md says.
- **3.1.1, 3.1.2** (Meep): The language is Japanese.
- **2.4.2** (Meep): Look at another category, a category's new name and the trash.

## What is announced

- **M4** (Meep): Each live region is mounted, has its role and changes as [UI.md](../../../docs/UI.md#interaction-and-accessibility) says.
- **M5** (Meep): A button that can't be used for a while is as UI.md says, also when it is pressed again while it waits.

## Forms and mistakes

Signing in, the composer, a card, a category's name, the theme, the file picker.

- **3.3.2** (Meep): The passphrase, a memo's text and a category's name need no visible label besides the placeholder that some have: their place says what they are.
- **3.3.1, 3.3.3** (Meep): Try a wrong passphrase, an empty one, a memo that is too long, a file that isn't an image, one image too many, and a category's name that is empty or too long.
- **3.2.2** (Meep): Try choosing a theme with the arrow keys, and leaving a half-typed category name.

## Colors and contrast

- **1.4.3** (Meep): Text has the contrast that [UI.md](../../../docs/UI.md#look) asks.
- **1.4.11** (Meep): Icons and edges have the contrast that UI.md asks.
- **M6** (Meep): `src/app.css` supports high contrast on purpose. Look also at the links in a memo.

## Zoom, text size and turning the device

- **1.4.4** (Meep): Larger text keeps to what [UI.md](../../../docs/UI.md#look) asks.
- **1.4.10** (Meep): Look also at the viewer and a long category name.

## Mouse and touch

- **2.5.8** (Meep): On a touch screen, [UI.md](../../../docs/UI.md#interaction-and-accessibility) asks for more and names its exceptions.
- **2.5.1, 2.5.7** (Meep): Look at the viewer, the drawer and adding an image.

## Time and motion

- **2.2.2, 2.3.1** (Meep): The GIF in README.md repeats without an end on purpose, so that whoever scrolls to it late still sees it from its start.
- **M7** (Meep): Reduced motion is honored as [UI.md](../../../docs/UI.md#look) says.
