# Accessibility

The numbers are success criteria of [WCAG 2.2](https://www.w3.org/TR/WCAG22/), levels A and AA. Those that begin with `M` aren't among them. "Every state" means each screen with everything on it that can be empty, filled, open, chosen, waiting or wrong.

## With the keyboard alone, and where the focus goes

- **2.1.1**: Everything that a mouse or a finger can do can be done with keys.
- **2.1.2**: Tab, Shift+Tab or Esc leads out of every place, also out of a text field, an open menu and a dialog.
- **2.1.4**: No single letter, digit or sign works as a shortcut away from the control it belongs to.
- **2.4.1**: The link that skips the menu comes first and leads to the content, in every screen and at every width, with the menu open and closed.
- **2.4.3**: Tab follows the order in which things are seen and used, forwards and backwards. What opens gets the focus or comes next, and what is closed, hidden or behind a dialog is skipped.
- **2.4.7**: The focus can be seen on everything that takes it, in both themes, also on what takes it only from code (a heading, a card's row).
- **2.4.11**: The top bar, a notice, a menu or the end of the screen never hides all of what has the focus.
- **3.2.1**: The focus arriving somewhere never submits anything, opens no dialog or window, and leads to no other screen. It may change what belongs to the place: a tooltip shows, an entry unfolds, a menu that was left closes.
- **M1**: The focus never falls to the page itself. When the element that has the focus disappears, is hidden or stops working, the focus moves to the nearest meaningful place, else to the screen's heading. If the person already moved it, it is left where it is. This holds for each action that can do so: adding, deleting, undoing, restoring, renaming, closing, signing out, and a notice that goes away by itself.
  - (HTML): The page itself is `body`, and the heading takes the focus with `tabindex="-1"`.
- **M9**: A change from elsewhere can take away what had the focus: an entry, a notice, a button, a text field that stops working, or the whole screen when the server ends the sign-in or another tab signs in. On any device, the focus then goes to a place where typing changes nothing, not to a text field to write in: keys may still be coming. From a text field it doesn't go to a button either, since the next Space would press it.

## What a screen reader is given

- **4.1.2**: Every control has a name, the role that fits what it does, and its state: open or closed, chosen, current, not available, busy, wrong. The state changes when the control does. Look for a control inside another, one with a name but no role, and one that is hidden from the tree but takes the focus.
- **1.1.1**: Every icon, image and mark that says something says it in words too, and only once; decoration stays silent. Text only for screen readers spells out symbols: "image 2 of 5", not "2/5".
- **1.3.1**: What the look says is in the tree: headings, lists, groups with their names, a label with its field, a hint or an error with what it explains, times.
  - (HTML): Times are in `<time>`. There is one `main`, and landmarks can be told apart. A list that isn't inside a `<nav>` and whose bullets CSS takes away has `role="list"`: otherwise Safari no longer tells a screen reader that it is a list.
- **1.3.2**: Read from top to bottom, the tree makes sense in the order it has. Look at what is drawn over the page, and at what CSS puts in another place than it has in the tree.
- **2.4.4, 2.4.6**: A name says what it is for without the rest of the screen: which entry, which image, a new tab. Headings and labels too. Names stay useful when the entry is empty or the same as another.
- **2.5.3**: The name of every control starts with the visible text on it, so that voice control can use it.
- **3.1.1, 3.1.2**: The page says which language it is in, and no part of the app's own text is in another language without saying so.
- **2.4.2**: The title names the screen, and follows it: another screen, a new name, signing in and out, back and forward.

## What is announced

- **4.1.3**: Each result, wait and failure that shows without taking the focus is announced, once, in words that make sense alone. Values that keep changing, such as a count of characters, stay outside the live regions.
- **M4**: Each result that can't be told from where the focus is is announced. No live region is inside something `inert`, hidden, closed or behind a modal dialog at the moment it speaks: what changes there isn't read, not even once the region can be used again.
- **M5** (HTML): A button that can't be used for a while and stays `disabled` can't have the focus at that moment.

## Forms and mistakes

- **3.3.2**: Every field has a label that can be seen, also once something is typed. What a field takes, such as a limit, is said before or as soon as it matters.
- **3.3.1, 3.3.3**: A mistake is described in words, at the field that has it, tied to it in the tree, and with what to do when that is known.
- **3.2.2**: Typing or choosing changes nothing beyond the field without warning.
- **1.3.5, 3.3.8** (browsers): The password field tells the browser what it is, so a password manager can fill it, and pasting works.

## Colors and contrast

Both themes, and what changes in each: chosen, focused, hovered, pressed, disabled, wrong.

- **1.4.3**: Text has a contrast of at least 4.5:1 in every state (large text too, for which the criterion asks less), placeholders and text on colored rows included, and over an image or a blurred page in the worst case too, such as a white photo in the light theme. What is disabled is exempt.
- **1.4.11**: Icons that say something, and the edges of fields and buttons that nothing else shows, have a contrast of at least 3:1 against what is next to them, and so do the marks for chosen and focused. What is disabled is exempt, and so is a frame that only groups, such as the one around a card.
- **1.4.1**: Color is never the only sign: errors, the current row, a link inside text, a disabled button, a button that deletes for good.
- **1.3.3**: No text or message tells people what to do only by a place, shape, color or picture.
- **M6**: With the system's high contrast, controls, icons, links, the current row and the focus can still be seen.

## Zoom, text size and turning the device

- **1.4.4**: At every size up to 200%, by zooming and by larger text alone, everything stays readable, uncovered, in reach and inside the window, in narrow and wide windows. So does text without a place to break, such as a URL, a long word or a file name. Look at the page as well: checking the controls alone misses text that is squeezed or cut off.
- **1.4.10**: At 400%, everything works with scrolling in one direction only: every screen, dialog, menu and notice, a long name, a long word or URL.
- **1.4.12**: With the wider spacing that the criterion names, no text is cut off or lies on other text. The underlines of links still lie under them.
- **1.3.4**: Nothing, the manifest included, holds the app to upright or sideways, and all of it can be used on a phone held sideways, about 844 × 390, and with a keyboard taking half of the height.

## Mouse and touch

- **2.5.8**: Every target is at least 24 × 24px, or stands far enough from the next one, as the criterion counts it. A control may take presses outside its box.
- **2.5.1, 2.5.7**: Whatever a swipe, a pinch or a drag does, a button in view does too.
- **2.5.2**: Nothing happens on pressing down, only on letting go, and moving away first cancels it.
- **1.4.13**: What shows on hover or focus (tooltips, a row's buttons, the link bubble) can be closed with Esc without moving, stays while the mouse is on it, and doesn't go away by itself. What the browser alone draws, such as the tooltip of a `title`, is exempt.

## Time and motion

- **2.2.1**: What goes away after a time (the undo button, results, signing out by itself) can be reached some other way, or waits while the person is on it.
- **2.2.2, 2.3.1**: Nothing moves for more than five seconds, except while something is really going on, and nothing flashes.
- **M7**: With reduced motion, nothing slides, spins or fades. What spun has a still sign instead.
  - (CSS): Reduced motion applies to every `transition`, `animation`, `@keyframes` and scroll, those that a package brings along included.

## The same everywhere

- **3.2.3**: The menu, the top bar and a card's buttons come in the same order in every screen.
- **3.2.4**: What does the same has the same name and icon everywhere, and what does something else has another.
