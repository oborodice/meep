# UI and accessibility

These rules apply to what the app shows and how it responds to the user.

## Text

- A notice that is a sentence (errors, sync notices, confirmations, empty screens) ends with 「。」. Buttons, accessible names, tooltips, headings and placeholders don't.
- Use the established words: 「送信」「再送信」「削除」「移動」「確認」「再度」「拡大表示」「縮小」, 「サインイン」「サインアウト」, 「パスフレーズ」, 「未送信」, 「添付」, 「バージョン」, 「全て」.
- Say only what the user needs to act on: no internals (e.g. that an image was resized), no obvious advice.

## Look

- A new part looks like the existing parts that do the same job: a menu or notice laid over the page like the settings menu, a small bubble like the tooltip, a dialog in daisyUI's `modal-box`, a text button like 「キャンセル」, a selected frame, a focused field, a small button. Its sizes and spaces suit what its content is for, not only its neighbors. If that precedent has a problem of its own, fix it as well, or open an issue when the fix is large.
- Colors: only daisyUI's theme colors (`bg-base-100`, `text-base-content`, `btn-primary`…), so both themes follow. An exception has a comment that says why, or lies on what has the same color in both themes, such as a photo. Theme tweaks live in `src/app.css`; change the light and dark ones together. Borders use `border-line` or `border-line-strong`, not `base-300`. Reuse existing colors before adding one.
- Contrast in both themes: text at least 4.5:1, meaningful icons and control borders at least 3:1. What is disabled is exempt, and so is the frame around a card, which only groups. Muted text and icons use `text-base-content/70`.
- Red (`text-error`) only when the user must do something; states that fix themselves stay muted. Every red message has the warning icon (`WarningIcon`), so color is never the only signal.
- The brand color (`#2563eb`) is `--color-primary` in both themes in `src/app.css`, and the light in `public/icon.svg` and `public/maskable.svg`; change them together.
- After changing `public/icon.svg` or `public/maskable.svg`, run `node scripts/icons.ts` to redraw their PNGs.
- When the app no longer looks as in the GIF of [README.md](../README.md), make the GIF again with `node .claude/skills/audit/scripts/app/readme-gif.ts <port>`, in a worktree without `.dev.vars` whose local data may go, and look at it. When what happens in it changes too, change its text alternative.
- Icons come from [Lucide](https://lucide.dev/icons), not hand-written paths. Import each from `@lucide/svelte/icons/<name>`: importing from `@lucide/svelte` makes the dev server and the type check read every icon.
- Icons go through `src/lib/ui/Icon.svelte`, stroke width 2, at `md` (20px: top bar, composer, a selected card's bottom row, viewer, a notice's ×) or `sm` (16px: other buttons on cards and trash cards, buttons on thumbnails, sidebar rows).
- The font sizes of `.input`, `.textarea` (16px) and text `.btn-sm` (14px) are set in `src/app.css` outside any layer, so a `text-*` class on the element has no effect.
- With the browser's text size at anything up to 200%, everything stays readable, uncovered and inside the window, in narrow and wide windows. So does text without a place to break, such as a URL, a long word or a file name. Look at the page as well: checking the controls alone misses text that is squeezed or cut off. The menu moves beside the memos at 48rem, which is 1536px at 200%.
- Honor `prefers-reduced-motion`: `prefersReducedMotion` from `svelte/motion` in code, `motion-safe:` in CSS.
- Tailwind's `ease-out` is a different curve from CSS `ease-out`. Motion that runs alongside daisyUI's uses `ease-[ease-out]`.

## Interaction and accessibility

- Icon-only buttons use `IconButton`. Their tooltip is the `aria-label` or a shorter part of it. Buttons that every card shows put the memo in the name (`memo-name.ts`); those shown only on the selected card don't need it.
- A notice's button that only dismisses it is the × icon; one that does something, such as 「元に戻す」 or 「更新する」, is text.
- What a person does to memos, images and categories can be undone or changed back, or the app asks first. When it can be, the app doesn't ask. Exception: 「×」 on an image in the composer removes it at once, without an undo, since the image has usually just been attached and can be attached again.
- An accessible name starts with the visible words, so voice control can use them. Text only for screen readers spells out symbols (「n枚目（全m枚）」, not 「n/m」).
- Esc closes only the frontmost layer (tooltip, bubble, menu, dialog), not what's behind it. Inside the image viewer, one Esc closes the tooltip and the viewer together. 「サインアウトしています…」 can't be closed ([why](ARCHITECTURE.md#client-data-and-sync)).
- Focus never falls to `body`. When the focused element disappears, is hidden or stops working, move focus to the nearest meaningful place, else the screen's heading (`tabindex="-1"`). Leave focus alone if the user already moved it.
  - When a text field stops working by itself, that place isn't a button: the next Space of someone still typing would press it.
  - On touch devices, move focus into a text field only when the user asked to write there or a text field already had focus (`mayFocusTextField`), since the on-screen keyboard would cover the screen. Else pick a place that isn't a text field, such as the card's row, or 「画像を添付」 when focus should stay in the card or the composer.
  - On any device, a change from elsewhere can take away what had focus: a card, a notice, a button, or the whole screen when the server ends the sign-in or another tab signs in. Then pick a place where typing changes nothing, not a text field to write in: keys may still be coming.
- The second press of a double click or tap is ignored when something else has moved or opened under the pointer (`src/lib/stray-press.ts`). Buttons that people press several times in a row, each press bringing the next one under the pointer (「×」 on an image), share a `data-press-series`, so that fast presses on purpose get through.
- What moves the layout when the user leaves a field (a row that closes, a card that goes away, an added row) waits until the press that left it ends (`afterPress` in `src/lib/focus/after-press.ts`): the focus moves when the press begins, and what was pressed would move from under the pointer before the click.
- A button that can't be used for a while (after pressing, while switching) gets `aria-disabled` and does nothing (`IconButton`'s `inactive`), so focus stays on it. When the reason is one that people can't be expected to know, such as a limit that is reached, pressing it says so (`oninactiveclick`); undo with nothing to undo needs no words. While waiting, add `aria-busy` and a spinner (`busy`, `BusyLabel`).
- Content shifts only as the immediate result of what the user just did there. Exception: to keep the composer in sight, changes from elsewhere move the cards while the page is at its very top with nothing in a card selected, or while focus is in a visible composer that holds a draft. Notices that come and go by themselves (sync, 「未送信」, timeouts) must not push content.
- Live regions stay mounted and only their content changes (`LiveRegion`): urgent notices in `role="alert"`, others in `role="status"`. Keep changing values, such as a character count, outside the region. Announce the result of an action whenever it can't be told from where the focus is (`Announcer.svelte`). What changes behind a modal dialog or in an `inert` region (behind the open menu of a narrow screen, or the sign-in screen) isn't read, not even once the region can be used again. For a notice that goes by itself, use `ShownFor`'s `showWhenReadable`; for one that stays, `rereadWhenReadable`. Pass the region to both.
- Tell mouse-first devices apart only by `(pointer: fine)` (`hasFinePointer` in code, `pointer-fine:` and `not-pointer-fine:` in CSS), not by `(hover)`, width or user agent.
- On touch devices, small rows and buttons (not underlined text inside a sentence, such as 「更新する」) take the touch size (`min-h-touch`, `size-touch`), so every touch target matches. 「リンクを開く」, which floats over the text, extends only the area that takes the tap. There are two exceptions: the buttons on an image's thumbnail stay smaller, since larger ones would take the space that opens the image, and those beside a category's name grow with the text only up to 48px in width, to leave room for the name.
- Format dates with `Intl.DateTimeFormat` and `LOCALE` from `src/lib/locale.ts`, not the device's language.
- Render memo bodies as text, never as HTML.
- Leave `maxlength` off fields: the browser would silently cut pasted text. When a memo or a category's name is too long, say so with `TooLongAlert`, and don't add or save it until it is shortened. The composer's draft is still kept on the device.
