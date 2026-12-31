# Accessibility

The numbers are success criteria of [WCAG 2.2](https://www.w3.org/TR/WCAG22/), levels A and AA. Those that begin with `M` aren't among them. "Every state" means those in [states.md](../skills/audit-accessibility/states.md).

## With the keyboard alone

- **2.1.1**: Everything that a mouse or a finger can do can be done with keys.
- **2.1.2**: Tab, Shift+Tab or Esc leads out of every place, also out of a text field, an open menu and a dialog.
- **2.1.4**: No single letter, digit or sign works as a shortcut away from the control it belongs to.
- **2.4.1**: The link that skips the menu comes first and leads to the content, in every screen and at every width, with the menu open and closed.
- **2.4.3**: Tab follows the order in which things are seen and used, forwards and backwards. What opens gets the focus or comes next, and what is closed, hidden or behind a dialog is skipped.
- **2.4.7**: The focus can be seen on everything that takes it, in both themes, also on what takes it only from code (a heading, a card's row).
- **2.4.11**: The top bar, a notice, a menu or the end of the screen never hides all of what has the focus.
- **3.2.1**: Nothing opens, closes, sends or moves to another screen only because the focus arrived.
- **M1**: Each action that removes, hides or stops what has the focus leaves it at a meaningful place, never on the page itself: adding, deleting, undoing, restoring, renaming, closing, signing out, and a notice that goes away by itself.

## What a screen reader is given

- **4.1.2**: Every control has a name, the role that fits what it does, and its state: open or closed, chosen, current, not available, busy, wrong. The state changes when the control does. Look for a control inside another, one with a name but no role, and one that is hidden from the tree but takes the focus.
- **1.1.1**: Every icon, image and mark that says something says it in words too, and only once; decoration stays silent.
- **1.3.1**: What the look says is in the tree: headings, lists, groups with their names, a label with its field, a hint or an error with what it explains, times.
- **1.3.2**: Read from top to bottom, the tree makes sense in the order it has. Look at what is drawn over the page.
- **2.4.4, 2.4.6**: A name says what it is for without the rest of the screen: which entry, which image, a new tab. Headings and labels too. Names stay useful when the entry is empty or the same as another.
- **2.5.3**: The name of every control holds the visible text on it.
- **3.1.1, 3.1.2**: The page says which language it is in, and no part of the app's own text is in another language without saying so.
- **2.4.2**: The title names the screen, and follows it: another screen, a new name, signing in and out, back and forward.

## What is announced

- **4.1.3**: Each result, wait and failure that shows without taking the focus is announced, once, in words that make sense alone.
- **M4**: Each result that can't be told from where the focus is is announced. No live region is inside something `inert`, hidden, closed or behind a modal dialog at the moment it speaks.

## Forms and mistakes

- **3.3.2**: Every field has a label that can be seen, also once something is typed. What a field takes, such as a limit, is said before or as soon as it matters.
- **3.3.1, 3.3.3**: A mistake is described in words, at the field that has it, tied to it in the tree, and with what to do when that is known.
- **3.2.2**: Typing or choosing changes nothing beyond the field without warning.

## Colors and contrast

Both themes, and what changes in each: chosen, focused, hovered, pressed, disabled, wrong.

- **1.4.3**: Text has the contrast that the criterion asks in every state, placeholders and text on colored rows included, and over an image or a blurred page in the worst case too, such as a white photo in the light theme.
- **1.4.11**: Icons that say something, and the edges of fields and buttons that nothing else shows, have the contrast that the criterion asks against what is next to them. The marks for chosen and focused need 3:1 as well.
- **1.4.1**: Color is never the only sign: errors, the current row, a link inside text, a disabled button, a button that deletes for good.
- **1.3.3**: No text or message tells people what to do only by a place, shape, color or picture.
- **M6**: With the system's high contrast, controls, icons, links, the current row and the focus can still be seen.

## Zoom, text size and turning the device

- **1.4.4**: At every size up to 200%, by zooming and by larger text alone, nothing is cut off, covered or out of reach.
- **1.4.10**: At 400%, everything works with scrolling in one direction only: every screen, dialog, menu and notice, a long name, a long word or URL.
- **1.4.12**: With the wider spacing that the criterion names, no text is cut off or lies on other text. The underlines of links still lie under them.
- **1.3.4**: Nothing, the manifest included, holds the app to upright or sideways, and all of it can be used on a phone held sideways, about 844 × 390, and with a keyboard taking half of the height.

## Mouse and touch

- **2.5.8**: Every target is at least 24 × 24px, or stands far enough from the next one, as the criterion counts it. A control may take presses outside its box.
- **2.5.1, 2.5.7**: Whatever a swipe, a pinch or a drag does, a button in view does too.
- **2.5.2**: Nothing happens on pressing down, only on letting go, and moving away first cancels it.
- **1.4.13**: What shows on hover or focus (tooltips, a row's buttons, the link bubble) can be closed with Esc without moving, stays while the mouse is on it, and doesn't go away by itself.

## Time and motion

- **2.2.1**: What goes away after a time (the undo button, results, signing out by itself) can be reached some other way, or waits while the person is on it.
- **2.2.2, 2.3.1**: Nothing moves for more than five seconds, except while something is really going on, and nothing flashes.
- **M7**: With reduced motion, nothing slides, spins or fades. What spun has a still sign instead.

## The same everywhere

- **3.2.3**: The menu, the top bar and a card's buttons come in the same order in every screen.
- **3.2.4**: What does the same has the same name and icon everywhere, and what does something else has another.
