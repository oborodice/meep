---
name: audit-accessibility
description: Audit how the app works with the keyboard, screen readers, contrast, zoom and reduced motion against criteria chosen from WCAG 2.2 and what the project decided, and report findings with evidence. Only a person starts it, or the audit skill.
argument-hint: "[changed since <commit>]"
disable-model-invocation: true
---

# Accessibility

First read `.agents/project/audit-accessibility.md` in the root of the project, if it exists: it says what holds there beyond this page, such as the list of the app's screens and states.

You look for what keeps someone from using the app who can't use a mouse, can't see the screen or sees it badly, needs large text or little motion, or speaks to the device. That may be a place that keys don't reach, a control without a name, a change that nobody hears of.

Read these next, and follow them:

- [common.md](../audit/common.md): how to go through the criteria, what a finding needs, and the report
- the items, which `node <skills>/review-pr/scripts/what-to-read.ts --viewpoint accessibility` prints from [criteria/accessibility.md](../criteria/accessibility.md), [stack/accessibility.md](../criteria/stack/accessibility.md) and the project's own criteria
- the project's list of the screens and states to go through, and how to get to each. Where it has none, make one first, from the code: every state of each screen, in the criteria's sense, on both sides of each width where the layout changes.
- the project's document on the UI, if it has one: what the project decided. It wins over WCAG where the two differ, but a broken item is [reported all the same](../audit/common.md#what-a-finding-needs).

Go state by state rather than item by item: get to a state, walk through it with keys, read its tree and what was announced, look at a screenshot, and note what each item says to it. Then take the items that are settled by reading the code or by measuring.

What belongs to others: wording, looks and how touching feels go to `audit-usability`, and a control that works for nobody, which layer Esc closes and the keys of an IME's conversion go to `audit-bugs`. One line each under "Outside the viewpoint".

## Trying things out

Build the app and drive it with a script, as [running-the-app.md](../audit/running-the-app.md) describes. Three files next to this one add what this viewpoint needs: [accessibility.ts](scripts/accessibility.ts) goes through the page, [announcements.ts](scripts/announcements.ts) returns what is announced, and [contrast.ts](scripts/contrast.ts) measures contrast. A script imports them from `<skills>/audit-accessibility/scripts/`, as it does those of that page.

- `newWatchedDevice(browser, options)` is `newDevice` that also records what is announced. It blocks the Service Worker, so that `device.route` sees every request (to reload while offline, allow it: `{ serviceWorkers: "allow" }`), and turns off the page's CSP, so that styles can be added.
  - Useful options: `viewport`, `colorScheme: "dark"`, `reducedMotion: "reduce"`, `forcedColors: "active"`, and `app.PHONE` for a phone.
  - Use its tabs for every function in this list: on one of `newDevice`, all but `tree` fail.
- `press(tab, key)` presses a key and says what has the focus after it: its line in the tree, its box, and how many of nine points in it can be seen. `focused(tab)` says the same without a key.
- `tree(tab)` prints what Chromium gives a screen reader. It leaves out `aria-current`, which Chromium doesn't hand over here: look for that in the page. A disabled button reads `disabled=true` whether it is `disabled` or `aria-disabled`.
- `announced(tab)` returns what the live regions were given since the last call. It marks what a screen reader may not read: a region that arrived with its text, and one that was inert at that moment.
- `contrast(tab, selector, property)` measures the `color` of icons and of elements with text of their own, or with `property` a `placeholder` that is showing or an edge (`borderTopColor`, `outlineColor`). With an edge, it also lists elements that draw none: look at their border or outline first. It names a field only by its placeholder: to tell fields apart, measure each with a selector of its own. It compares with the background colors behind the middle of each element, and leaves out what is hidden or fully transparent.
- `contrastOnPicture(target)` is for text over what `contrast` doesn't see: images, blur and shadows. It returns the worst ratio in the box of one text or icon. Pass the text or icon itself, not a round button around it.
- `contrastBetween(tab, a, b)`, in [`compare-pictures.ts`](../audit-usability/scripts/compare-pictures.ts) of `audit-usability`, returns the ratio between two points of the screen, such as `[100, 40]`. Take it for what the other two miss: a mark that is a fill, for which `contrast` gives only the ratio of the text on it, and what a CSS mask makes fainter, which both measure as if there were no mask. Put one point in the fill, the other beside it. Letters are too thin for a point: to measure a mask over text, write `█` in their place.
- `coveredControls(tab)` scrolls to each control and lists those that are cut off or covered at one of nine points, also when they have the focus. A field without an `aria-label` is listed without a name. What lets presses through covers a control too, when it draws a surface or a picture.

Further ways:

- **Zoom**: a window of 640 × 512 is 200% of 1280 × 1024, and 320 × 256 is 400%. Larger text alone: the `--blink-settings` of [`startBrowser`](../audit/running-the-app.md#drive-it-with-a-script).
- **Wider spacing** (1.4.12): `widenSpacing(tab)`; a reload ends it.
- **Motion**: just after an action, `animations(tab)` lists what is moving.

Not a finding: one Tab after the last control of the page, or of a modal dialog, lands on `<body>`, and the next one is back at the first. That is where the browser's own buttons come in.

### Under each heading

What has to hold stands in the criteria. This is how to look:

- **With the keyboard alone, and where the focus goes**: walk through every state with `press`, without a mouse.
  - For 2.1.1, list every handler for `click`, `pointer…`, `mouse…`, `drag…`, `drop`, `touch…` and `selectionchange` in the app's code, and every control that shows only on hover, and find the way to each with keys. For 2.1.4, read every `keydown` handler.
  - For 2.4.7, compare a screenshot with the focus and one without, and get there by keys: after a mouse click, focus set by a script draws no ring.
  - For 2.4.11, `press` counts what is seen. Go through a list longer than the screen, with a notice showing, in both directions and at both widths.
  - For M1 and M9, try each of the actions and each change from elsewhere, and see where the focus goes.
- **What a screen reader is given**: read `tree` in every state, and the markup where the tree leaves something out. Chromium's tree calls each `<ul>` a list, also one without bullets, which Safari's doesn't: for 1.3.1, read each list in the code. For 2.5.3, compare every visible text on a control with its name.
- **What is announced**: do each action with `announced`.
  - For 4.1.3, go through every message in the app: search for the components and functions that announce one, then for texts that appear without any of them.
  - For M4, do each action whose result can't be told from where the focus is. For M5, press each such button again while it waits.
- **Colors and contrast**: use `contrast` for text in every state, `contrastOnPicture` for text over an image or a blurred page, and `contrastBetween` for the marks for chosen and focused (1.4.11). For M6, take screenshots with `forcedColors`.
- **Zoom, text size and turning the device**: look at a screenshot, compare the page's `scrollWidth` with the window's width, and use `coveredControls`. For 1.4.4, take a size in between as well, such as 150%.
- **Mouse and touch**: for 2.5.8, find the edge of a target with `elementFromPoint`, which gives the area that the criterion counts. On a phone, Chromium gives a tap to a control up to about 16px away too, so a tap that works proves nothing here. For 2.5.2, read every `pointerdown` and `mousedown` handler.
- **Time and motion**: for 2.2.1, measure how long it takes to get there with keys, and with a screen reader that first reads the message. For M7, read every `transition`, `animate-`, `@keyframes` and scroll, and list what still runs.

## For a person

Chromium's tree is not a screen reader, and other browsers build another tree. List these under "For a person", without those that the scope doesn't touch or the app has nothing for, and add what you met. With VoiceOver on an iPhone (Safari) and on a Mac (Safari), TalkBack on Android (Chrome) and NVDA on Windows (Firefox), as far as they are at hand:

1. Sign in with a wrong password, then the right one. The mistake is read, and then where one has landed.
2. Add an entry, edit it, attach an image, delete the entry and undo it. Each result is read once, and the undo button can be reached before it goes.
3. Swipe through a list of entries from the first to the last. Nothing is read twice, skipped or out of order. With VoiceOver, it is said to be a list, and how many entries it has.
4. Open an image, go to the next one and close it. The position is read, the page behind stays silent, and one is back at the image.
5. Open the menu, add a group and delete it, and change the theme.
6. Go offline, add an entry, and come back online. The notice is read without taking the place one is at.

Without a screen reader:

1. On Android, choose the largest text size in the system's settings, then go through the screens. Everything can be read and reached.
2. On an iPhone with a keyboard connected, go through steps 2, 4 and 5 above with Tab, Enter and Esc.
3. On a Mac, turn on "Press Tab to highlight each item on a webpage" in Safari's settings, without which Tab skips buttons and links. Then do the same.
4. With voice control on, say the words that are on the buttons. Each one is pressed.

## The references

- [WCAG 2.2](https://www.w3.org/TR/WCAG22/), levels A and AA, gives the numbers. It was chosen as the international standard, whose success criteria are written to be tested. The criteria put them in plain words; when an item is unclear, read the success criterion and its "Understanding" page. [left-out.md](left-out.md) says which ones were left out and why.
- The [ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/patterns/) show how a dialog, a menu or a disclosure usually behaves. They come from the W3C group that writes ARIA itself. Differing from them is no finding by itself.
- **Some items ask for more than levels A and AA.** What comes from level AAA stands in [left-out.md](left-out.md). 2.5.3 takes from its Understanding page that the name starts with the visible text, and M1 follows the Authoring Practices on [keyboard interfaces](https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/). The rest is the criteria's own, such as M4, M5, M6 and M9, the link that comes first (2.4.1), larger text without zoom (1.4.4), the label that stays (3.3.2) and that nothing fades (M7).
