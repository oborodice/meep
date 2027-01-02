# Screens and states

Every state to walk through, and how to get there with the [functions of the skill](../../skills/audit-accessibility/SKILL.md#trying-things-out). `app`, `a11y`, `device` and `tab` are those of the [example](../audit-accessibility.md#trying-things-out), and `failures` and `files` are the [shared scripts](../../skills/audit/running-the-app.md#drive-it-with-a-script).

Most states exist at both widths: 768px and more shows the menu beside the memos, less makes a drawer of it. That width holds at a text size of 16px only: try larger text at each width, not only at the narrow one. Another `newWatchedDevice` is another device on the same server; what it changes arrives within about five seconds.

## Signing in

- The first screen: `openTab` without `signIn`.
- While waiting: `failures.holdAnswers(device, "**/auth/sign-in")`.
- A wrong passphrase: `failures.answerWith(device, "**/auth/sign-in", 401)`. Too many tries: `429` with `{ "retry-after": "600" }` and the body `{ error: "Too many failed attempts" }`, by which the app tells its own `429`. Don't really use the tries up, or this server keeps you out as well. The server fails: `500`. An old version: `409`.
- Signed out by the server while in use: `failures.answerWith(device, "**/api/app/**", 401)`, then wait six seconds. Do it from the memos, with a dialog open, and with something half-typed. Sign in again after it.
- A browser that can't store anything: `failures.blockLocalStorage(device)`, then `tab.reload()`.

## Memos

- No memos yet, one, and more than are drawn at once (`STEP` in `IncrementalList.svelte`), which appear while scrolling.
- The composer: empty, with text, with images (`files.attach(app.composer(tab), ["public/pwa-512.png"])`), while an image is made smaller (`failures.slowDown(tab)`), with a file that isn't an image (`package.json`), with more images than fit, and with a text that is too long (`"あ".repeat(100_001)`).
- A card: not chosen, chosen, with a long text folded (from 11 lines on, wrapped ones included: `COLLAPSED_LINES` in `collapsible.svelte.ts`) and open, with a link and the cursor in it, with one, four and five images, chosen with images, too long, and emptied and left.
- A card left while an image is still being added, once with three images and once with four: hold the image back with the `createImageBitmap` line under [Notices](#notices). With four, the spinner comes half a second after leaving, beside the button for images.
- A card whose images can't be read: `failures.answerWith(device, "**/api/app/images/**", 500)` on a new device, before signing in.
- Just after deleting: the notice with the undo button, reached, used, left with Esc, and left until it goes.
- Just after removing an image from a card, by mouse and by keyboard: the notice with the undo button, after one image and after several; reached, used, left with Esc, and left until it goes.
- The same after removing the only content of a memo; then leave the emptied card, once while the notice shows and once after it has gone.
- The trash: empty, with memos and images, restoring, and the question before deleting for good.

## Categories

- Adding one, renaming one, both given up with Esc and left with Tab, and with a name that is too long (`"あ".repeat(51)`), also after leaving the field.
- A category without and with memos, one with a name of 50 characters, and more of them than the screen is high.
- The question before deleting one, with and without memos in it, and the screen after deleting the one that is open.
- Another device deletes the open category while something is half-typed.

## Over the page

- The menu beside the memos, with each kind of screen open, a category among them.
- The drawer, open and closed, and its Tab order: `{ viewport: { width: 400, height: 800 } }`.
- The settings menu (`app.openSettings(tab)`), the theme's list (`getByRole("combobox")` in it), and the question before signing out (`app.askSignOut(tab)`).
- Signing out with unsent memos: `failures.answerWith(device, "**/api/app/memos/*", 500)`, add a memo, then sign out and confirm. While signing out: `failures.holdAnswers(device, "**/auth/sign-out")`.
- The image viewer: from the composer, from a card and from the trash; the first, a middle and the last image; one image alone; an image that can't be read; and the first opening while its code loads (`failures.holdAnswers(device, "**/assets/ImageViewer-*.js")`).
- The tooltips, by mouse and by keyboard.

## Notices

- The sync button: while it runs, when it worked, and when it failed (`failures.answerWith(device, "**/api/app/**", 500)`).
- The first sync on a new device: while it runs (`failures.holdAnswers(device, "**/api/app/changes?*")` before signing in), offline (then `device.setOffline(true)`), and when it failed (`failures.answerWith(device, "**/api/app/changes?*", 500)` before signing in). With some memos listed while the rest is on its way: the state `first-receipt-partly` in the usability audit's [tour.ts](../audit-usability/tour.ts) shows how.
- Receiving keeps failing on a device that has received everything: `failures.answerWith(device, "**/api/app/changes?*", 500)` after the first sync, then wait a little over a minute (`RECEIVE_FAILING_LONG_MS`).
- Offline with an unsent memo: `device.setOffline(true)`. The server fails: `failures.answerWith(device, "**/api/app/memos/*", 500)`. Unsent for over a day: then `tab.clock.install({ time: Date.now() + 25 * 3_600_000 })` and `tab.reload()`.
- Waiting long for another tab: in a second tab, `tab.evaluate(() => void navigator.locks.request("meep-send", () => new Promise(() => {})))`, then wait two minutes (`LONG_WAIT_MS`) in the first.
- The app is out of date: `failures.answerWith(device, "**/api/app/**", 409)`, then wait six seconds. Do it with the drawer open and while writing too.
- Updating fails: on a device with `{ serviceWorkers: "allow" }`, `failures.failUpdates(tab)`, then make the app out of date and press 「更新する」.
- The memo being typed in goes away: with the focus in its text, trash it on another device, or, to have it deleted for good, empty its text there and leave the card. In a category, move it too: nothing in the app does that, so use `app.sendMemos(tab, [{ id, categoryId: null }])`.
- An image couldn't be attached after its card had gone: attach a photo to a card, trash the memo before the photo is there (hold it back with `tab.evaluate(() => { const make = createImageBitmap; window.createImageBitmap = async (...args) => { await new Promise((done) => setTimeout(done, 5000)); return make(...args); }; })`), and wait. With several unreadable files, too.
- The device can't save: `failures.failWrites(tab)`, then add a memo. It can't read: `failures.failReads(tab)`, then `tab.reload()`.
