# UI and accessibility

These rules apply to what the app shows and how it responds to the user. What holds for the UI of any app, such as the contrast of text and where the focus goes when its element disappears, isn't repeated here: agents read it in the criteria ([accessibility](../.agents/skills/criteria/accessibility.md), [usability](../.agents/skills/criteria/usability.md)).

## Text

- A notice that is a sentence (errors, sync notices, confirmations, empty screens) ends with 「。」. Buttons, accessible names, tooltips, headings and placeholders don't.
- Use the established words: 「送信」「再送信」「削除」「移動」「確認」「キャンセル」「再度」「拡大表示」「縮小」, 「サインイン」「サインアウト」, 「パスフレーズ」, 「未送信」, 「添付」, 「バージョン」, 「全て」.

## Look

- A new part looks like the existing parts that do the same job: a menu or notice laid over the page like the settings menu, a small bubble like the tooltip, a dialog in daisyUI's `modal-box`, a text button like 「キャンセル」, a selected frame, a focused field, a small button.
- Colors: only daisyUI's theme colors (`bg-base-100`, `text-base-content`, `btn-primary`…), so both themes follow. An exception has a comment that says why, or lies on what has the same color in both themes, such as a photo. Theme tweaks live in `src/app.css`; change the light and dark ones together. Borders use `border-line` or `border-line-strong`, not `base-300`.
- Muted text and icons use `text-base-content/70`.
- Red (`text-error`) only when the user must do something, or on a button for a deletion that the app asks about first (`btn-error` in the dialog); states that fix themselves stay muted. Every red message has the warning icon (`WarningIcon`), so color is never the only signal.
- The brand color (`#2563eb`) is `--color-primary` in both themes in `src/app.css`, and the light in `public/icon.svg` and `public/maskable.svg`; change them together.
- After changing `public/icon.svg` or `public/maskable.svg`, run `node scripts/icons.ts` to redraw their PNGs.
- When the app no longer looks as in the GIF of [README.md](../README.md), make the GIF again with `node .agents/project/audit/scripts/readme-gif.ts <port>`, with a free port for `<port>`, in a worktree without `.dev.vars` whose local data may go, and look at it. When what happens in it changes too, change its text alternative.
- Icons come from [Lucide](https://lucide.dev/icons), not hand-written paths.
- Icons go through `src/lib/ui/Icon.svelte`, stroke width 2, at `md` (20px: top bar, composer, a selected card's bottom row, viewer, a notice's ×) or `sm` (16px: other buttons on cards and trash cards, buttons on thumbnails, sidebar rows).
- The font sizes of `.input`, `.textarea` (16px) and text `.btn-sm` (14px) are set in `src/app.css` outside any layer, so a `text-*` class on the element has no effect.
- The menu moves beside the memos at 48rem, which is 1536px when the browser's text size is 200%.
- Honor `prefers-reduced-motion`: `prefersReducedMotion` from `svelte/motion` in code, `motion-safe:` in CSS.

## Interaction and accessibility

- Icon-only buttons use `IconButton`. Their tooltip is the `aria-label` or a shorter part of it. Buttons that every card shows put the memo in the name (`memo-name.ts`); those shown only on the selected card don't need it.
- A notice's button that only dismisses it is the × icon; one that does something, such as 「元に戻す」 or 「更新する」, is text.
- What a person does to memos, images and categories can be undone or changed back, or the app asks first. When it can be, the app doesn't ask. Exception: 「×」 on an image in the composer removes it at once, without an undo, since the image has usually just been attached and can be attached again.
- Esc closes only the frontmost layer (tooltip, bubble, menu, dialog), not what's behind it. Inside the image viewer, one Esc closes the tooltip and the viewer together. 「サインアウトしています…」 can't be closed ([why](ARCHITECTURE.md#client-data-and-sync)).
- On touch devices, `mayFocusTextField` decides whether the focus may go to a text field. When it may not, pick a place that isn't one, such as the card's row, or 「画像を添付」 when focus should stay in the card or the composer.
- The second press of a double click or tap is ignored when something else has moved or opened under the pointer (`src/lib/stray-press.ts`). Buttons that people press several times in a row, each press bringing the next one under the pointer (「×」 on an image), share a `data-press-series`, so that fast presses on purpose get through.
- Unfolding a memo longer than the screen with the keyboard (「全て表示」) leaves the focus on the button, which moves below the screen with the end of the text. This is on purpose: what the user wants then is the text, whose beginning stays in sight, and the next Tab brings the focus back into sight. Moving the focus to the text could open the keyboard on a touch device, and scrolling to the button would take the beginning away.
- What moves the layout when the user leaves a field (a row that closes, a card that goes away, an added row) waits until the press that left it ends (`afterPress` in `src/lib/focus/after-press.ts`): the focus moves when the press begins, and what was pressed would move from under the pointer before the click.
- A button that can't be used for a while (after pressing, while switching) gets `aria-disabled` and does nothing (`IconButton`'s `inactive`), so focus stays on it. When the reason is one that people can't be expected to know, such as a limit that is reached, pressing it says so (`oninactiveclick`); undo with nothing to undo needs no words. While waiting, add `aria-busy` and a spinner (`busy`, `BusyLabel`).
- Changes from elsewhere shift content in one case only: to keep the composer in sight, they move the cards while the page is at its very top with nothing in a card selected, or while focus is in a visible composer that holds a draft.
- Live regions stay mounted and only their content changes (`LiveRegion`): urgent notices in `role="alert"`, others in `role="status"`. Announce the result of an action whenever it can't be told from where the focus is (`Announcer.svelte`).
  - A notice may come while its region can't be read: behind a modal dialog, or in an `inert` region (behind the open menu of a narrow screen, or the sign-in screen). For one that goes by itself, use `ShownFor`'s `showWhenReadable`; for one that stays, `rereadWhenReadable`. Pass the region to both.
- Tell mouse-first devices apart only by `(pointer: fine)` (`hasFinePointer` in code, `pointer-fine:` and `not-pointer-fine:` in CSS), not by `(hover)`, width or user agent.
- On touch devices, small rows and buttons (not underlined text inside a sentence, such as 「更新する」) take the touch size (`min-h-touch`, `size-touch`), so every touch target matches. 「リンクを開く」, which floats over the text, extends only the area that takes the tap.
  - There are two exceptions: the buttons on an image's thumbnail stay smaller, since larger ones would take the space that opens the image, and those beside a category's name grow with the text only up to 48px in width, to leave room for the name.
- Format dates with `Intl.DateTimeFormat` and `LOCALE`, and numbers that can pass 999 with `formatNumber`, both from `src/lib/locale.ts`, not by the device's language.
- Leave `maxlength` off fields: the browser would silently cut pasted text. When a memo or a category's name is too long, say so with `TooLongAlert`, and don't add or save it until it is shortened. The composer's draft is still kept on the device.
