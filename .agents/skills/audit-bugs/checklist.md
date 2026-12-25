# Bugs checklist

Each item names a kind of mistake that this app has made or could make, where to look, and what is right. Where it says "try", reading alone doesn't settle it; [Trying things out](SKILL.md#trying-things-out) says how.

## Writing and editing

The composer, the cards and the category names: `src/lib/memos/`, `src/lib/categories/`, `shared/memo.ts`.

- **B1**: What was typed is what is kept, to the letter: spaces and empty lines at either end, tabs, line breaks from Windows. Follow text from the field to the device, the Worker and back, and compare after a reload.
- **B2**: Text typed right before something else survives it: a reload, closing the page, changing screens, 「完了」, signing out. Try each within `SAVE_DELAY_MS` of the last letter.
- **B3**: Looking changes nothing: opening, selecting and leaving a card, or opening a name field and leaving it as it was, writes nothing, sends nothing and moves neither the update time nor the order.
- **B4**: A draft in the composer, with its images, survives what isn't about it: the viewer, the menu, a sync, signing in again, its category being deleted. Where a draft is dropped on purpose, a comment says so.
- **B5**: "Empty" means the same everywhere: in the composer, in a card that is left, for a memo with only images, for spaces, line breaks and `　`. An empty card is removed, and one that is only empty for a moment is not.
- **B6**: At the length limit, one over it, and back under it, the text, the notice and what is saved agree. See what becomes of text over the limit when the card is left, trashed or reloaded.
- **B7**: Undo and redo walk through the steps the person made: typed, pasted, cut, dropped, converted by an IME. They never bring back another memo's text or an older version of text that changed elsewhere, and they start empty where the comments say they do.
- **B8**: Lists are in the order the screen promises, also with equal times, after editing, restoring and undoing, and after a reload.

## Typing through an IME

Every listener for `keydown`, `beforeinput`, `input` and `blur` in `src/`. Try both orders of events that [running-the-app.md](../audit/running-the-app.md#typing-through-an-ime) gives: Chrome's and Safari's.

- **B9**: The Enter, Esc, arrows and shortcuts that belong to a conversion do nothing else: they don't add, confirm, cancel, close or move. [CODE.md](../../../docs/CODE.md#conventions) names the check. Look for a handler without it.
- **B10**: Nothing rewrites a field during a conversion: a save, a pull, a limit on the length, a change of height, a redraw. Text is neither doubled nor cut.
- **B11**: Leaving in the middle of a conversion (pressing a button, another card, a link) keeps what the field showed.

## Values at the edges

- **B12**: Text at its extremes goes through every place that takes text (body, category name, app name, passphrase): one letter, the limit, 100,000 letters in one line, thousands of short lines, right-to-left text, only a line break.
- **B13**: Code that cuts, counts or compares text treats what a person sees as one letter as one: an emoji with a skin tone or made of several, a flag, が as two code points, a rare kanji outside the basic plane. No half letter is shown, stored or sent.
- **B14**: Names are trimmed, checked and limited the same way in the field, the store and the Worker. Two equal names, or one like 「ゴミ箱」, still lead to the right place.
- **B15**: A link in a memo is found from its first to its last letter and opens what is underlined: next to Japanese text and punctuation, in brackets, with brackets inside, several in a line, at the very start and end, very long, in capitals.
- **B16**: Dates are right in the device's time zone, on the day the clocks change, at midnight and at New Year, for the screen and for file names. Try a time zone behind UTC and one with a half hour.
- **B17**: Times and durations hold when the device's clock jumps back or ahead: order, "updated" before "created", timers, what counts as old.
- **B18**: The trash's 30 days are the same in the text, the Worker's job and `/api/v1`: just before, exactly at and just after the limit.
- **B19**: Zero and the empty string aren't taken for "nothing": look for `if (x)`, `||` and `??` on numbers, texts and counters, and for a first use that looks like "not received yet", or the reverse.
- **B20**: Lists of zero, one, `STEP`, `STEP + 1` and several thousand entries work: memos, trash, categories, images. Look at each spread into a call, each batch and each list of values in a query, and find what limits its length.
- **B21**: Values from outside code are compared as their format defines, not by exact spelling: headers, URLs, media types, file names, the settings in `app.config.local.ts`, quoting in `.dev.vars.example`.

## Features that meet

Write down what a person can do and what can be open or under way, from `src/App.svelte` and what it renders. Then go through the pairs, and list in the report the ones you tried.

- **B22**: Two things under way at once don't disturb each other: editing, a conversion, resizing images, a sync, signing out, an open viewer, menu, dialog, drawer or name field, the undo notice.
- **B23**: What is shown goes away while it is used: the category on screen, the memo whose image is open, the card being edited or resized for, the row being renamed. The person ends up somewhere sensible, and what they were writing isn't lost.
- **B24**: An action reaches the thing it was started on, also when the list moved meanwhile. Look for an index, or an object copied earlier, used after a wait.
- **B25**: Open one layer on top of another in each combination that can happen, such as a tooltip in a menu, or a dialog from the menu or the drawer. Esc closes what [UI.md](../../../docs/UI.md#interaction-and-accessibility) says, and back and pressing outside close the front layer only, once. Every way to close a layer (key, button, back, outside, its content going away) leaves the same state behind.
- **B26**: Every address works when opened directly, reloaded, or reached with back and forward: each screen, an unknown one, a deleted category, a layer's entry in the history. Back never does nothing, and never skips a screen.
- **B27**: Crossing 768px, turning the phone and zooming, with something open or half typed, keep it usable. Nothing opens or closes by itself later.
- **B28**: "The card was left" is decided right for everything that takes focus away for a while: the file picker, a dialog, the viewer, the sharing screen, another window.
- **B29**: Deleting, undoing, restoring and deleting forever act on the right memo, also one after another and on several memos in quick succession.

## Timing

- **B30**: Every button, key and gesture that starts something does it once when pressed twice or held down, with the same result as one press. Try each in states of different size, such as with and without an image or with one line and many, and look at what lies under the pointer after the first press: the second one mustn't reach something else. [`pressTwice`](../audit/running-the-app.md#drive-it-with-a-script) tells, and `holdKey` there holds a key. Try single presses that last a moment too (`pressSlowly`), and a slow device.
- **B31**: An answer or a file that comes late changes only what still wants it: after its screen, card or layer is gone, after a newer request, after the person did something else. Read what follows each `await` and `.then` that changes state, and ask what may have changed since.
- **B32**: Data that a pull brings while something on this device is typed, being written or not yet sent never replaces the newer change, for each field, also when the pull started first. What was deleted here stays deleted.
- **B33**: Each timer is stopped or started anew when what it waits for goes away, happens again or is held. Look at every `setTimeout`, and at timers in a page that was in the background.
- **B34**: State outside a component (a flag, a map, a cache, "is hovered") is cleared by every way its subject ends, not only the usual one: a removed element gets no `mouseleave` or `blur` it could count on.
- **B35**: After a failure, the same action can be tried again and nothing stays busy: a rejected promise nobody handles, a module that didn't load, an image that couldn't be read, a spinner without `finally`.
- **B36**: Code that reads, waits and then writes checks again when it writes, in the stores, in IndexedDB transactions and in the Worker's jobs.

## Svelte

- **B37**: `$derived`, not `$effect`, computes a value from others. Where an effect sets state, look for a moment when the old value shows or is used, for a loop, and for typed text it overwrites.
- **B38**: An effect or `$derived` runs again for everything it depends on: a value read only in one branch, after an `await`, through `untrack`, or in a plain variable, `Map` or `Set` isn't followed.
- **B39**: A component whose props change without it being made again shows the new ones: values taken from a prop once, at the start, and the comments that allow it.
- **B40**: The key of each `{#each}` is unique and stays with its entry, never the index. Try equal entries, and see that focus, scroll and half-typed text stay with the right one.
- **B41**: What an effect, an attachment or `onMount` starts ends with it: listeners, observers, object URLs, timers. Open and close each screen, card and layer a hundred times and compare what [`countLeftovers`](trying-out.md) returns.
- **B42**: Going through the whole app leaves the console clean: no exception, no unhandled rejection, no Svelte warning. The dev server prints warnings that the built app doesn't.

## Layout that code measures

- **B43**: Text fields fit their text, with no line cut off and no gap, after typing, pasting, undo, a change from outside, a new width, other text spacing, and after having been hidden.
- **B44**: What is laid over text or placed next to something (underlines, the link bubble, tooltips, notices) stays on it after scrolling, a new width, folding a card and a change above it.
- **B45**: A list that loads more as it is scrolled reaches its last entry: after deleting many, after a jump to the end, in a tall window, after coming back to the screen.
- **B46**: Adding, removing, folding and leaving a card keep the place the person was looking at.

## Images

`src/lib/images/`, `shared/image.ts`.

- **B47**: Unusual files are attached or refused with a message, and never block the next one: 1px, 20,000px, a very long strip, transparent, animated, turned by its EXIF data, empty, cut off, not an image, a wrong ending.
- **B48**: The picker, pasting and dropping behave the same: several at once, the same file twice, text and an image together, more than there is room for, while others are being resized.
- **B49**: Images keep their order and stay with their memo when others are added, removed or fail. The viewer, its counter and the download show the one that was meant.
- **B50**: The viewer takes keys, buttons, mouse, swipes and pinches in any mix: a drag that returns to its start, a second finger, the first and last image, a single one, pressing during the slide.

## What the app says

- **B51**: Each notice, label and empty screen is true when it shows and goes when it stops being true. For each text, find every condition that shows and hides it, and look for a state they miss.
- **B52**: Numbers and names in a text match what they count: with none, one and many, after a removal, with a name that is empty or long.

## The Worker on its own

- **B53**: Each limit gives the same answer on both sides of it, in the app and in the Worker: a value the app allows is never refused with 400, since that [drops the change](../../../docs/ARCHITECTURE.md#server).
- **B54**: The queries are right for `NULL`, for equal values in the order, for rows in the trash, deleted or in a deleted category, and for a `since` of zero or beyond the last change.
- **B55**: `/api/v1` does what `openapi.yml` says for every combination of its parameters, on memos with no text, with images and in a deleted category.
- **B56**: The daily jobs do the right thing with nothing to do, with thousands of rows, when run twice, and when one step fails: the others still run.

## The scripts

`scripts/`, `.agents/skills/*/scripts/`, `vite/`, and the commands in `package.json` and `lefthook.yml`.

- **B57**: Arguments: none, too many, an unknown flag, an empty one, one that starts with `-`, one with a space, quotes or Japanese. The script does the right thing or says what is wrong.
- **B58**: It works from another folder, from a worktree, through `.claude/skills/`, and in a path with a space or Japanese in it.
- **B59**: It never reports success for what didn't happen. Follow each command it runs: when it fails, is cancelled, or ends well after doing nothing, the script stops, says so and exits with an error.
- **B60**: A failure or Ctrl-C at any step leaves no temporary folder, lock, worktree or changed file behind, and running the script again works.
- **B61**: What it reads from other tools is understood in every form they give: colored, empty, several lines or entries, a name that only partly matches, another order, another version or system. Compare each flag with the oldest version the docs allow.
- **B62**: What it assumes about the repository is checked or holds: uncommitted changes, `origin/main` that moved, a branch that exists already, no network.
- **B63**: The build in `vite/` puts every setting in place whole: characters that HTML, JSON or a script would read differently, a missing `app.config.local.ts`, one that sets only part or sets something to `undefined`.

## Browsers

- **B64**: Code that relies on something browsers differ in says so and handles each: the order of `blur`, `click` and focus, events of removed elements, what IndexedDB and the clipboard accept, sharing files. List the places where Safari or Firefox could differ, for a person to try.
