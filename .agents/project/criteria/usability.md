# Usability: Meep

The entry is a memo: a new one is written in the composer, an old one in its card. The names in U13 and U60 are those of the categories, up to 50 characters long. The document on the UI is [UI.md](../../../docs/UI.md).

## Words

From [Text](../../../docs/UI.md#text). Whether a text is true belongs to `audit-sync` too.

- **U1** (Meep): Each text ends with 「。」 or without it, as UI.md says.
- **U2** (Meep): What has an established word in UI.md goes by that word.
- **U9** (Meep): Sentences are in です・ます. The forms of a label are verb, noun, and noun with する.
- **U10** (Meep): The unit is 件 for memos and 枚 for images, and digits are half-width.
- **U12** (Meep): `(pointer: fine)` decides which device it is.
- **U13** (Meep): The quotation marks are 「」.

## Sizes and places

From [Look](../../../docs/UI.md#look) and [Interaction and accessibility](../../../docs/UI.md#interaction-and-accessibility).

- **U15** (Meep): The exceptions are those that UI.md names.
- **U16** (Meep): Look at the part of a thumbnail that opens the image, and the part of a category's row that opens the category.
- **U23** (Meep): The space is that of `--spacing-gutter` and `--spacing-card`. The kinds of card are the composer, a card and a card in the trash.
- **U24** (Meep): The column is `--container-column` wide.
- **U26** (Meep): The menu moves at the width that UI.md names: at the usual text size, look at 767 and 768.
- **U28** (Meep): One comes for writing and the newest memos.

## Looks and states

From [Look](../../../docs/UI.md#look).

- **U33** (Meep): The parts are those within each group that UI.md's first rule under "Look" names. Icons have the size that UI.md gives them, and muted parts have its shade.
- **U34** (Meep): Each use of `text-error` and `btn-error`, and each message without it, keeps UI.md's rule for red.
- **U35** (Meep): The exceptions are those of UI.md, and borders use the colors that it names. Look also for a Tailwind color with a number.
- **U36** (Meep): A notice's button that does something is a word, as UI.md says.

## Waiting, and what comes by itself

- **U39** (Meep): This holds for whatever is done to memos, images, categories and the theme, such as adding, deleting, undoing and restoring.
- **U40** (Meep): The waits are opening the app with many memos, signing in, signing out, syncing, updating, making an image smaller, loading a thumbnail and a large image, saving an image, the first memos on a new device.
- **U41** (Meep): While signing out, one only has to see that it hasn't stopped.
- **U44** (Meep): What [UI.md](../../../docs/UI.md#interaction-and-accessibility) says may move is excepted. "Scrolled a little" means that the composer is still in view.

## Nothing there, and failures

From [UI.md](../../../docs/UI.md). Whether anything is lost belongs to `audit-sync`.

- **U46** (Meep): The lists are the memos, the trash and a category.
- **U48** (Meep): Reading takes a second per four characters (the pace of Japanese subtitles).
- **U49** (Meep): The notices are: out of date, memos still to be received, not read, not saved, waiting long for another tab, unsent, offline, the result of a sync or of another action, the typed-in memo that went, undo, an image that failed.

## What an action does

The actions are: add, edit, finish, delete, undo, restore, delete for good, attach, remove and save an image, add, rename and delete a category, change the theme, sync, update, sign out.

- **U52** (Meep): Each action keeps the rule of [UI.md](../../../docs/UI.md#interaction-and-accessibility) on undoing and asking, with its exception.
- **U57** (Meep): The fields are the composer, a card, a new category, a renamed one and the passphrase.

## Finding one's way

- **U59** (Meep): Look also at a card and one in the trash.
- **U60** (Meep): Take 200 memos and 30 categories.

## Fingers and keyboards of phones

From [Interaction and accessibility](../../../docs/UI.md#interaction-and-accessibility).

- **U64** (Meep): `mayFocusTextField` decides it, and [UI.md](../../../docs/UI.md#interaction-and-accessibility) says where else the focus goes.

## Other browsers

The tests and the audits run in Chromium only.

- **U70** (Meep): The oldest browsers are those that [Requirements](../../../docs/INSTALL.md#requirements) names.
- **U73** (Meep): Try a Japanese font.
- **U72** (Meep): Look for `h-screen` too.
