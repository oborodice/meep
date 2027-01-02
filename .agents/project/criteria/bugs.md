# Bugs: Meep

The entry in B5, B7, B23 and B29 is a memo. The server is the Worker.

## Writing and editing

The composer, the cards and the category names: `src/lib/memos/`, `src/lib/categories/`, `shared/memo.ts`.

- **B2** (Meep): A card's edit is finished with 「完了」, and the card is saved `SAVE_DELAY_MS` after the last letter. Try the composer and the names within that time too.
- **B4** (Meep): The draft is the composer's. Look also at the draft's category being deleted.
- **B5** (Meep): Look at the composer and at a card that is left. A card that was emptied here is removed when it is left; one that was emptied on another device or in another tab, or is only empty for a moment, is not.
- **B68** (Meep): What a device stores is H2, H3 and S3 of `sync`. Look here at what the Worker writes for a request, and what the scripts write.

## Typing through an IME

[running-the-app.md](../../skills/audit/running-the-app.md#typing-through-an-ime) says how to make both orders.

- **B9** (Meep): The check is the one that [CODE.md](../../../docs/CODE.md#conventions) names.

## Values at the edges

- **B12** (Meep): The places are the body, a category's name, the app's name and the passphrase.
- **B14** (Meep): Names that the app uses itself are those such as 「ゴミ箱」 and 「全てのメモ」.
- **B18** (Meep): The time is the trash's 30 days, and the API is `/api/v1`.
- **B20** (Meep): The lists are memos, trash, categories and images. `STEP` is how many are drawn at once.
- **B21** (Meep): Look also at the settings in `app.config.local.ts` and the quoting in `.dev.vars.example`.

## Features that meet

- **B23** (Meep): Look also at the category on screen.
- **B25** (Meep): What Esc closes is what [UI.md](../../../docs/UI.md#interaction-and-accessibility) says, with its exceptions.
- **B26** (Meep): The deleted entry is a category.
- **B27** (Meep): The width is the one at which [UI.md](../../../docs/UI.md#look) moves the menu beside the memos. Try it also with the browser's text size at 200%.

## Timing

- **B30** (Meep): What waits until the press ends, and how, stands in [UI.md](../../../docs/UI.md#interaction-and-accessibility). Where the second press hits the next of the [buttons that are pressed in a row](../../../docs/UI.md#interaction-and-accessibility), it is ignored only when the touches are less than 200 ms apart.

## Svelte

- **B65** (Meep): `link-bubble.svelte.ts` shows how a class keeps an element that it only reads.

## Images

`src/lib/images/`, `shared/image.ts`.

- **B49** (Meep): The entry is a memo, or the draft of one.

## The server on its own

- **B54** (Meep): The queries are right for rows in the trash, deleted or in a deleted category, and for a `since` of zero or beyond the last change.
- **B55** (Meep): The API is `/api/v1`, and its description `openapi.yml`. Try memos with no text, with images and in a deleted category.

## The scripts

`scripts/`, `.agents/skills/*/scripts/`, `.agents/project/`, `vite/`, and the commands in `package.json` and `lefthook.yml`.

- **B63** (Meep): The build is in `vite/`, and the file of settings is `app.config.local.ts`.
