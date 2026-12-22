# UI and accessibility

These rules apply to what the app shows and how it responds to the user.

## Text

- A notice that is a sentence (errors, sync notices, confirmations, empty screens) ends with 「。」. Buttons, accessible names, tooltips, headings and placeholders don't.
- Use the established words: 「送信」「再送信」「削除」「移動」「確認」「再度」「拡大表示」「縮小」, 「サインイン」「サインアウト」, 「パスフレーズ」, 「未送信」, 「添付」, 「バージョン」, 「全て」.
- Say only what the user needs to act on: no internals (e.g. that an image was resized), no obvious advice.

## Look

- A new part looks like the existing parts that do the same job (a layer over the page, a selected frame, a focused field, a small button). If that precedent has a problem of its own, fix it as well, or open an issue when the fix is large.
- Menus and notices laid over the page (the settings menu, the floating notices) are lifted off it as the settings menu is: `rounded-box`, `border-line`, `bg-base-100` and `shadow-lg`. Small bubbles (tooltips, the link bubble) use `bg-base-200` and `shadow-sm`; dialogs keep daisyUI's `modal-box`.
- Colors: only daisyUI's theme colors (`bg-base-100`, `text-base-content`, `btn-primary`…), so both themes follow. Theme tweaks live in `src/app.css`; change the light and dark ones together. Borders use `border-line` or `border-line-strong`, not `base-300`. Reuse existing colors before adding one.
- Contrast in both themes: text at least 4.5:1, meaningful icons and control borders at least 3:1. Muted text and icons use `text-base-content/70`.
- A text button in daisyUI's default color (`btn` with no color) is filled almost like the surface it sits on, so it gets the `button-frame` border (`src/app.css`), as 「元に戻す」 and 「キャンセル」 do. Rows in a menu (`btn-ghost`, such as 「サインアウト」) show neither fill nor border, like the sidebar's rows, and need none.
- Red (`text-error`) only when the user must do something; states that fix themselves stay muted. Every red message has the warning icon (`WarningIcon`), so color is never the only signal.
- The brand color (`#2563eb`) is `--color-primary` in both themes in `src/app.css`, and the light in `public/icon.svg` and `public/maskable.svg`; change them together.
- Icons go through `src/lib/ui/Icon.svelte`, stroke width 2, at `md` (20px: top bar, composer, viewer) or `sm` (16px: cards, trash cards, sidebar rows, thumbnails).
- The font sizes of `.input`, `.textarea` (16px) and text `.btn-sm` (14px) are set in `src/app.css` outside any layer, so a `text-*` class on the element has no effect.
- Honor `prefers-reduced-motion`: `prefersReducedMotion` from `svelte/motion` in code, `motion-safe:` in CSS.
- Tailwind's `ease-out` is a different curve from CSS `ease-out`. Motion that runs alongside daisyUI's uses `ease-[ease-out]`.

## Interaction and accessibility

- Icon-only buttons use `IconButton`. Their tooltip is the `aria-label` or a shorter part of it. Buttons on a card put the memo in the name (`memo-name.ts`), except those shown only while the card is selected (「画像を添付」, a thumbnail's 「×」 and download): no other card shows them at the same time.
- An accessible name starts with the visible words, so voice control can use them. Text only for screen readers spells out symbols (「n枚目（全m枚）」, not 「n/m」).
- Esc closes only the frontmost layer (tooltip, bubble, menu, dialog), not what's behind it. Inside the image viewer, one Esc closes the tooltip and the viewer together.
- Focus never falls to `body`. When the focused element disappears, is hidden or stops working, move focus to the nearest meaningful place, else the screen's heading (`tabindex="-1"`). Leave focus alone if the user already moved it.
- A button that can't be used for a while (after pressing, while switching) gets `aria-disabled` and does nothing (`IconButton`'s `inactive`), so focus stays on it. While waiting, add `aria-busy` and a spinner (`busy`, `BusyLabel`).
- Content shifts only as the immediate result of what the user just did there. Notices that come and go by themselves (sync, 「未送信」, timeouts) must not push content.
- Live regions stay mounted and only their content changes (`LiveRegion`): urgent notices in `role="alert"`, others in `role="status"`. Keep changing values, such as a character count, outside the region. When an action removes the pressed button, announce the result (`Announcer.svelte`).
- Tell mouse-first devices apart only by `(pointer: fine)` (`hasFinePointer` in code, `pointer-fine:` and `not-pointer-fine:` in CSS), not by `(hover)`, width or user agent.
- On touch devices, small rows and buttons take the touch size (`min-h-touch`, `size-touch`, from `--spacing-touch` in `src/app.css`), so every touch target matches.
- Format dates with `Intl.DateTimeFormat` and `LOCALE` from `shared/locale.ts`, not the device's language.
- Render memo bodies as text, never as HTML. Leave `maxlength` off the memo body: the browser would silently cut pasted text.
