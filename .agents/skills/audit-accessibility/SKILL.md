---
name: audit-accessibility
description: Audit how Meep works with the keyboard, screen readers, contrast, zoom and reduced motion against criteria chosen from WCAG 2.2 and docs/UI.md, and report findings with evidence. Only a person starts it, or the audit skill.
argument-hint: "[changed since <commit>]"
disable-model-invocation: true
---

# Accessibility

You look for what keeps someone from using the app who can't use a mouse, can't see the screen or sees it badly, needs large text or little motion, or speaks to the device. That may be a place that keys don't reach, a control without a name, a change that nobody hears of.

Read these first, and follow them:

- [common.md](../audit/common.md): how to go through the criteria, what a finding needs, and the report
- the items, which `node <skills>/review-pr/scripts/what-to-read.ts --viewpoint accessibility` prints from [criteria/accessibility.md](../criteria/accessibility.md), [stack/accessibility.md](../criteria/stack/accessibility.md) and [project/criteria/accessibility.md](../../project/criteria/accessibility.md)
- [states.md](states.md): the screens and states to go through, and how to get to each
- [UI.md](../../../docs/UI.md): what the project decided. It wins over WCAG where the two differ.

Go state by state rather than item by item: get to a state, walk through it with keys, read its tree and what was announced, look at a screenshot, and note what each item says to it. Then take the items that are settled by reading the code or by measuring.

What belongs to others: wording, looks and how touching feels go to `audit-usability`, and a control that works for nobody, which layer Esc closes and the keys of a conversion go to `audit-bugs`. One line each under "Outside the viewpoint".

## Trying things out

Build the app and drive it with a script, as [running-the-app.md](../audit/running-the-app.md) describes. Three files next to this one add what this viewpoint needs: [accessibility.ts](scripts/accessibility.ts) goes through the page, [announcements.ts](scripts/announcements.ts) returns what is announced, and [contrast.ts](scripts/contrast.ts) measures contrast.

```ts
import * as app from "./.agents/skills/audit/scripts/app/app.ts";
import * as a11y from "./.agents/skills/audit-accessibility/scripts/accessibility.ts";
import { announced } from "./.agents/skills/audit-accessibility/scripts/announcements.ts";
import { contrast } from "./.agents/skills/audit-accessibility/scripts/contrast.ts"; // and contrastOnPicture

const server = await app.startServer(4473); // a free port of your own
const browser = await app.startBrowser();
const device = await a11y.newWatchedDevice(browser);
const tab = await app.openTab(device, server.url);
await app.signIn(tab);

await app.composerField(tab).focus();
await tab.keyboard.type("牛乳を買う");
console.log(await a11y.press(tab, "Control+Enter"), await announced(tab));
for (let i = 0; i < 10; i++) console.log(await a11y.press(tab, "Tab"));
console.log(await a11y.tree(tab));
console.log(await contrast(tab, "body *"));

await browser.close();
await server.stop();
```

- `newWatchedDevice(browser, options)` is `newDevice` that also records what is announced. It blocks the Service Worker, so that `device.route` sees every request (to reload while offline, allow it: `{ serviceWorkers: "allow" }`), and turns off the page's CSP, so that styles can be added. Useful options: `viewport`, `colorScheme: "dark"`, `reducedMotion: "reduce"`, `forcedColors: "active"`, and `app.PHONE` for a phone. Use its tabs for every function in this list: on one of `newDevice`, all but `tree` fail.
- `press(tab, key)` presses a key and says what has the focus after it: its line in the tree, its box, and how many of nine points in it can be seen. `focused(tab)` says the same without a key.
- `tree(tab)` prints what Chromium gives a screen reader. It leaves out `aria-current`, which Chromium doesn't hand over here: look for that in the page. A disabled button reads `disabled=true` whether it is `disabled` or `aria-disabled`.
- `announced(tab)` returns what the live regions were given since the last call. It marks what a screen reader may not read: a region that arrived with its text, and one that was inert at that moment.
- `contrast(tab, selector, property)` measures the `color` of icons and of elements with text of their own, or with `property` a `placeholder` that is showing or an edge (`borderTopColor`, `outlineColor`). It compares with the background colors behind the middle of each element, and leaves out what is hidden or fully transparent.
- `contrastOnPicture(target)` is for what `contrast` doesn't see: images, blur and shadows. It returns the worst ratio in the box of one text or icon. Pass the text or icon itself, not a round button around it.
- `coveredControls(tab)` scrolls to each control and lists those that are cut off or covered at one of nine points, also when they have the focus. What lets presses through covers a control too, when it draws a surface or a picture.

Further ways:

- **Zoom**: a window of 640 × 512 is 200% of 1280 × 1024, and 320 × 256 is 400%. Larger text alone: the `--blink-settings` of [`startBrowser`](../audit/running-the-app.md#drive-it-with-a-script).
- **Wider spacing** (1.4.12): `widenSpacing(tab)`; a reload ends it.
- **Motion**: just after an action, `animations(tab)` lists what is moving.

Not a finding: one Tab after the last control of the page, or of a modal dialog, lands on `<body>`, and the next one is back at the first. That is where the browser's own buttons come in.

### Under each heading

What has to hold stands in the criteria. This is how to look:

- **With the keyboard alone, and where the focus goes**: walk through every state with `press`, without a mouse.
  - For 2.1.1, list every handler for `click`, `pointer…`, `mouse…`, `drag…`, `drop`, `touch…` and `selectionchange` in `src/`, and every control that shows only on hover, and find the way to each with keys. For 2.1.4, read every `keydown` handler.
  - For 2.4.7, compare a screenshot with the focus and one without, and get there by keys: after a mouse click, focus set by a script draws no ring.
  - For 2.4.11, `press` counts what is seen. Go through a list longer than the screen, with a notice showing, in both directions and at both widths.
  - For M1, M8 and M9, try each of the actions and each change from elsewhere, and see where the focus goes.
- **What a screen reader is given**: read `tree` in every state, and the markup where the tree leaves something out. For 2.5.3, compare every visible text on a control with its name.
- **What is announced**: do each action with `announced`.
  - For 4.1.3, go through every message in the app: search for `LiveRegion`, `announce(` and `ErrorLine`, then for texts that appear without any of them.
  - For M4, do each action whose result can't be told from where the focus is. For M5, press each such button again while it waits.
- **Colors and contrast**: use `contrast` for text in every state, and `contrastOnPicture` for text over an image or a blurred page. For M6, take screenshots with `forcedColors`.
- **Zoom, text size and turning the device**: look at a screenshot, compare the page's `scrollWidth` with the window's width, and use `coveredControls`. For 1.4.4, take a size in between as well, such as 150%.
- **Mouse and touch**: for 2.5.8, find the edge of a target with `elementFromPoint`. For 2.5.2, read every `pointerdown` and `mousedown` handler.
- **Time and motion**: for 2.2.1, measure how long it takes to get there with keys, and with a screen reader that first reads the message. For M7, read every `transition`, `animate-`, `@keyframes` and scroll, and list what still runs.

## For a person

Chromium's tree is not a screen reader, and other browsers build another tree. List these under "For a person", without those that the scope doesn't touch, and add what you met. With VoiceOver on an iPhone (Safari) and on a Mac (Safari), TalkBack on Android (Chrome) and NVDA on Windows (Firefox), as far as they are at hand:

1. Sign in with a wrong passphrase, then the right one. The mistake is read, and then where one has landed.
2. Add a memo, edit it, attach an image, delete the memo and undo it. Each result is read once, and the undo button can be reached before it goes.
3. Swipe through a list of memos from the first to the last. Nothing is read twice, skipped or out of order.
4. Open an image, go to the next one and close it. The position is read, the page behind stays silent, and one is back at the image.
5. Open the menu, add a category and delete it, and change the theme.
6. Go offline, add a memo, and come back online. The notice is read without taking the place one is at.

Without a screen reader:

1. On Android, choose the largest text size in the system's settings, then go through the screens. Everything can be read and reached.
2. On an iPhone with a keyboard connected, go through steps 2, 4 and 5 above with Tab, Enter and Esc.
3. On a Mac, turn on "Press Tab to highlight each item on a webpage" in Safari's settings, without which Tab skips buttons and links. Then do the same.
4. With voice control on, say the words that are on the buttons. Each one is pressed.

## The references

- [WCAG 2.2](https://www.w3.org/TR/WCAG22/), levels A and AA, gives the numbers. The criteria put them in plain words; when an item is unclear, read the success criterion and its "Understanding" page. [left-out.md](left-out.md) says which ones were left out and why; sound or a help page would change that.
- The [ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/patterns/) show how a dialog, a menu or a disclosure usually behaves. Differing from them is no finding by itself.
