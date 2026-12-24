# Accessibility checklist

The numbers are success criteria of [WCAG 2.2](https://www.w3.org/TR/WCAG22/), levels A and AA. Those that begin with `M` are Meep's own; each names where it comes from. "Every state" means those in [states.md](states.md).

## With the keyboard alone

Walk through every state with `press`, without a mouse.

- **2.1.1**: Everything that a mouse or a finger can do can be done with keys. List every handler for `click`, `pointer…`, `mouse…`, `drag…`, `drop`, `touch…` and `selectionchange` in `src/`, and every control that shows only on hover, and find the way to each with keys.
- **2.1.2**: Tab, Shift+Tab or Esc leads out of every place, also out of a text field, an open menu, a dialog and the image viewer.
- **2.1.4**: No single letter, digit or sign works as a shortcut away from the control it belongs to. Read every `keydown` handler.
- **2.4.1**: The link that skips the menu comes first and leads to the memos, in every screen and at both widths, with the menu open and closed.
- **2.4.3**: Tab follows the order in which things are seen and used, forwards and backwards. What opens gets the focus or comes next, and what is closed, hidden or behind a dialog is skipped.
- **2.4.7**: The focus can be seen on everything that takes it, in both themes, also on what takes it only from code (a heading, a card's row). Compare a screenshot with the focus and one without, and get there by keys: after a mouse click, focus set by a script draws no ring.
- **2.4.11**: The top bar, a notice, a menu or the end of the screen never hides all of what has the focus: `press` counts what is seen. Go through a list longer than the screen, with a notice showing, in both directions and at both widths.
- **3.2.1**: Nothing opens, closes, sends or moves to another screen only because the focus arrived.
- **M1** (UI.md, Interaction and accessibility): The focus never falls to `<body>`. Try each action that removes, hides or stops what has the focus: adding, deleting, undoing, restoring, renaming, closing, crossing 768px, signing out, a notice that goes away by itself, and a memo or category that another device deletes. The place it goes to is a sensible one.
- **M2** (UI.md, same): Esc closes only the frontmost layer. Open one on top of another in each combination that can happen, such as a tooltip in a menu, or a dialog from the menu or the drawer.
- **M3** (CODE.md, Conventions): The Enter or Esc that ends composing Japanese text does nothing else, in every field. Read every `keydown` handler, and [try](SKILL.md#trying-things-out) one of each kind.

## What a screen reader is given

Read `tree` in every state, and the markup where the tree leaves something out.

- **4.1.2**: Every control has a name, the role that fits what it does, and its state: open or closed, chosen, current, not available, busy, wrong. The state changes when the control does. Look for a control inside another, one with a name but no role, and one that is hidden from the tree but takes the focus.
- **1.1.1**: Every icon, image and mark that says something says it in words too, and only once; decoration stays silent. Look at the image that failed to load, the mark on an unsent memo, spinners, and symbols such as `/`, `+` and `↗`, which UI.md wants spelled out.
- **1.3.1**: What the look says is in the tree: headings, lists, groups with their names, a label with its field, a hint or an error with what it explains, times as `<time>`. One `main`, and landmarks that can be told apart.
- **1.3.2**: Read from top to bottom, the tree makes sense in the order it has. Look at what is placed by CSS or drawn over the page: notices, bubbles, badges, the viewer's buttons.
- **2.4.4, 2.4.6**: A name says what it is for without the rest of the screen: which memo, which image, which category, a new tab. Headings and labels too. Names stay useful when the memo is empty, has only an image, starts with blank lines or is the same as another.
- **2.5.3**: The name contains the visible words, and starts with them (UI.md). Compare every visible text on a control with its name.
- **3.1.1, 3.1.2**: The page says it is Japanese, and no part of the app's own text is in another language without saying so.
- **2.4.2**: The title names the screen, and follows it: another category, a new name, the trash, signing in and out, back and forward.

## What is announced

Do each action with `announced`.

- **4.1.3**: Each result, wait and failure that shows without taking the focus is announced, once, in words that make sense alone. Go through every message in the app: search for `LiveRegion`, `announce(` and `ErrorLine`, then for texts that appear without any of them.
- **M4** (UI.md, same): Live regions are in the page before their text; only what must not wait is an `alert`; a value that changes with every key is outside. When an action removes the button that was pressed, its result is announced. Look also for a region that is inside something `inert`, hidden or closed at the moment it speaks.
- **M5** (UI.md, same): A button that can't be used for a while keeps the focus, says so (`aria-disabled`, `aria-busy`) and does nothing. Press each one again while it waits. A button that stays `disabled` can't have the focus at that moment.

## Forms and mistakes

Signing in, the composer, a card, a category's name, the theme, the file picker.

- **3.3.2**: Every field has a label that can be seen, also once something is typed. What a field takes, such as a limit, is said before or as soon as it matters.
- **1.3.5, 3.3.8**: The passphrase field tells the browser what it is, so a password manager can fill it, and pasting works.
- **3.3.1, 3.3.3**: A mistake is described in words, at the field that has it, tied to it in the tree, and with what to do when that is known. Try a wrong passphrase, an empty one, a memo that is too long, a file that isn't an image, one image too many, and a category's name that is empty or too long.
- **3.3.4**: Every deletion can be undone or asks first, and the question says what will be lost.
- **3.2.2**: Typing or choosing changes nothing beyond the field without warning. Try choosing a theme with the arrow keys, and leaving a half-typed category name.

## Colors and contrast

Both themes, and what changes in each: chosen, focused, hovered, pressed, disabled, wrong.

- **1.4.3**: Text has at least 4.5:1, or 3:1 when it is 24px, or 18.66px and bold: use `contrast` in every state, placeholders and text on colored rows included. What is disabled is exempt. For text over an image or a blurred page, use `contrastOnPicture` with the worst case, such as a white photo in the light theme.
- **1.4.11**: Icons that say something, the edges of fields and buttons that nothing else shows, and the marks for chosen and focused have at least 3:1 with what is next to them. The frame around a card only groups, so it is exempt.
- **1.4.1**: Color is never the only sign: errors, the current row, a link inside text, a disabled button, a button that deletes for good.
- **1.3.3**: No text or message tells people what to do only by a place, shape, color or picture.
- **M6** (`src/app.css`, which supports it on purpose): With the system's high contrast, controls, icons, links in a memo, the current row and the focus can still be seen: take screenshots with `forcedColors`.

## Zoom, text size and turning the device

Look at a screenshot, and compare the page's `scrollWidth` with the window's width.

- **1.4.4**: At 200%, by zooming and by larger text alone, nothing is cut off, covered or out of reach (`coveredControls`).
- **1.4.10**: At 400%, everything works with scrolling in one direction only: every screen, dialog, menu and notice, the viewer, a long category name, a long word or URL.
- **1.4.12**: With the wider spacing that the criterion names, no text is cut off or lies on other text. The underlines of links still lie under them.
- **1.3.4**: Nothing, the manifest included, holds the app to upright or sideways, and all of it can be used on a phone held sideways, about 844 × 390, and with a keyboard taking half of the height.

## Mouse and touch

- **2.5.8**: Every target is at least 24 × 24px, or stands far enough from the next one, as the criterion counts it. On a touch screen, UI.md asks for more and names its exceptions. A control may take presses outside its box: find the edge with `elementFromPoint`.
- **2.5.1, 2.5.7**: Whatever a swipe or a drag does, a button does too: in the viewer, in the drawer, and for adding an image.
- **2.5.2**: Nothing happens on pressing down, only on letting go, and moving away first cancels it. Read every `pointerdown` and `mousedown` handler.
- **1.4.13**: What shows on hover or focus (tooltips, a row's buttons, the link bubble) can be closed with Esc without moving, stays while the mouse is on it, and doesn't go away by itself.

## Time and motion

- **2.2.1**: What goes away after a time (the undo button, results, signing out by itself) can be reached some other way, or waits while the person is on it. Measure how long it takes to get there with keys, and with a screen reader that first reads the message.
- **2.2.2, 2.3.1**: Nothing moves for more than five seconds, except while something is really going on, and nothing flashes. What arrives from other devices doesn't move what the person is reading or writing.
- **M7** (UI.md, Look): With reduced motion, nothing slides, spins or fades: read every `transition`, `animate-`, `@keyframes` and scroll in `src/`, daisyUI's own included, and list what still runs. What spun has a still sign instead.

## The same everywhere

- **3.2.3**: The menu, the top bar and a card's buttons come in the same order in every screen.
- **3.2.4**: What does the same has the same name and icon everywhere, and what does something else has another.
