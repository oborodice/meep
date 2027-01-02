# Running the app

First read `.agents/project/audit/running-the-app.md` in the root of the project, if it exists: it says how this project's app is built, started and signed in to, and what the scripts have for it alone. Without it, take the commands from the project's documents.

How to use the built web app from a script in headless Chromium, with Playwright. The functions are in [`scripts/app/`](scripts/app/): [`app.ts`](scripts/app/app.ts) starts the browser, with the Playwright of the project, [`input.ts`](scripts/app/input.ts) acts like a hand or an IME, [`files.ts`](scripts/app/files.ts) gives the app files, [`failures.ts`](scripts/app/failures.ts) makes things fail, and [`slow-connection.ts`](scripts/app/slow-connection.ts) slows the connection and cuts it.

A device is a browser context, and a tab is a page in it. Each device has its own cookie, storage, locks and Service Worker, as two phones would, and all of them share what the server holds. Run everything from the worktree's root, with the Node.js and the Chromium that the project's setup installs.

## Build it

- Build what the app's users get, and run it on this machine with local data only.
- Do it in a worktree without the files that hold secrets, such as one that `node <skills>/audit/scripts/worktrees.ts add --at HEAD <name>` makes, and `… worktrees.ts remove <path>` takes away at the end. What those files hold can win over the values that a script uses.
- To start empty, stop the server and delete the checkout's local data, which is then gone for good. In a checkout that someone develops in, ask first.
- To try a proposal, change the files and build again (or use the project's dev server). [Take the change back](common.md#taking-a-change-back) afterwards, and build once more. For looks alone, `tab.addStyleTag({ content })` on a device with `{ bypassCSP: true }` needs no build.

## Drive it with a script

Write a script in the worktree's root, named after the worktree's folder, such as `audit-bugs-20261224-063015-1f9c03ab-try.ts`: no other agent on the machine has that name. Run it with `node`, stop it by its process ID when you must, and delete it at the end. It imports from `<skills>/audit/scripts/app/`, with `./` in front when that lies inside the project. Where the project's `package.json` says `"type": "commonjs"`, let its name end in `.mts`.

- Start the app's server first, from the script or [by hand](#the-server-alone). `startBrowser()` starts Chromium, `newDevice(browser)` makes a device, and `openTab(device, url)` opens the app in it. At the end, close the browser with `await browser.close()`, and stop the server.
- `startBrowser` takes launch arguments of Chromium: `["--blink-settings=defaultFontSize=32"]` is a browser whose owner chose larger text, which also changes the `rem` in media queries; a style on `html` doesn't. The second argument takes Playwright's other options. Playwright's setup may have installed only the headless shell: for a full Chromium or Chrome, give its `executablePath`, and for a window also `headless: false` (with `xvfb-run` on a machine without a screen).
- When that Chromium is missing and can't be installed, another version of the headless shell that is on the machine can stand in. In a folder of your own, make a link to that build's folder, named after the folder that the error asks for (`chromium_headless_shell-<number>`), and run every command with `PLAYWRIGHT_BROWSERS_PATH=<that folder>`, which works for the tests too. Name the version in your report.
- `newDevice` takes the options of Playwright's `newContext`, such as the `locale` and `timezoneId` of the people who use the app. `newDevice(browser, app.PHONE)` is a phone: touch, and a screen 412px wide. For another size, pass `{ ...app.PHONE, viewport: { width: 320, height: 568 } }`.
- To read what is announced to screen readers, take `newWatchedDevice` from [`accessibility.ts`](../audit-accessibility/scripts/accessibility.ts) and `announced` from [`announcements.ts`](../audit-accessibility/scripts/announcements.ts), as [`audit-accessibility`](../audit-accessibility/SKILL.md#trying-things-out) shows.
- `openTab` prints the page's warnings, errors and exceptions. Name the tabs when there are several. Where you make requests fail, `openQuietTab(device, url)` prints only the page's exceptions.
- Find things by role and name, as a person does.
- Playwright dismisses the browser's own `alert`, `confirm` and `prompt` at once, as if the person had canceled. To answer the next one, set `tab.once("dialog", (dialog) => dialog.accept("<text>"))` before the action.

These, in `files.ts`, take a list of paths or of drawn images:

- `attach(place, files)` picks files for the file field inside `place`. Playwright then keeps that field in memory, and with it the whole screen around it, also once the app has left it. Where you count what stays, use `paste` or `drop`: each call keeps only a field of its own, about 9 nodes.
- `paste(field, files, text)` and `drop(field, files, text)` paste or drop them on a text field.
- `await drawImage(tab, width, height, { color, type })` draws an image of that size, such as a very long strip.
- `await drawPhoto(tab, path, { width, height })` draws a JPEG, of 12 megapixels when no size is given, stores it at that path and returns the path. Unlike an image of one color, it takes about as long to make smaller as a photo.

These, in `failures.ts`, make something fail or slow:

- `intercept(device, url, handle)` hands each request to a function of yours, for what the others don't do, such as an answer whose body isn't JSON or a request that is lost: `(route) => route.abort()`.
- `answerWith(device, url, status, headers, body)` answers in place of the server, such as `500`. The body is `{}` when it is left out.
- `holdAnswers(device, url)` lets the server answer and keeps the answer back, to act in between: wait for `arrived`, act, then `await release()`.
- `holdFirstRequest(device, url)` keeps the first request from the server, in the same way. Later ones pass it, also the app's second try after it has given the first one up. On `release()` the first one arrives, late. To try a page that has gone, leave with `tab.goto("about:blank")`: when a tab closes, the browser itself may send what either function holds, and the server gets it twice.
- `failWrites(tab)`: the device can't save in IndexedDB. `failReads(tab)`: it can't read from it, now and after a reload.
- `blockLocalStorage(device)`: a browser that stores nothing for the site, from the next load on.
- `failUpdates(tab)`: changing to a new build fails, until a reload. It needs a device with its Service Worker.
- `slowDown(tab)` makes the page 20 times slower; on a busy machine, it still runs at full speed now and then.

`slowDown`, `intercept`, `answerWith`, `failWrites` and `failReads` return a function that ends it; after `failReads`, reload as well. Check that a failure really came about before its result counts, such as by the app's own notice, or by what is missing on the server: a function that does nothing makes the app look fine.

What a script easily gets wrong:

- **Going offline**: `device.setOffline(true)` holds for every tab. Where a Service Worker keeps the app's files, let it finish downloading them first. Going offline before that is a case of its own to try, such as once a new version is out.
- **Clicking**: `click()` presses and lets go at once, so it never shows a click that is lost because something moved in between. `input.pressSlowly(target)` does.
- **Pressing in a `sticky` header with the page scrolled**: Playwright's `click`, `tap` and `hover` scroll the page first, by hundreds of pixels. Where the place in the list matters, press the point instead: `tab.touchscreen.tap(x, y)` or `tab.mouse.click(x, y)`, from `boundingBox()`.
- **Pressing twice**: a second `click()` follows the button to its new place. `input.pressTwice(target, gap)` presses, or taps on a phone, the same point of the screen, and returns what the second press went to (`found`) and the time from one touch to the next (`gap`), which can be some milliseconds longer than you asked for.
  - It waits by the page's clock, so it never returns while `tab.clock.pauseAt` holds that.
  - Where the second press went to no control, `found` names the element there by all the text in it: `<div> Add` is a box around the button "Add", not the button.
  - That `found` is another button doesn't mean that the button was pressed, since an app may ignore such a second press: look at what happened.
  - When the button no longer takes presses, as with `pointer-events: none` on a disabled one, `found` names what lies around it, though the button is still there. On a phone, `found` can be a control some pixels beside the point, since Chromium gives a tap to that one too.
- **Holding a key**: `input.holdKey(tab, key, repeats)` sends the key repeats that a second `press` doesn't. The browser presses a button on each repeat of Enter; Space presses only when it is let go.
- **Data of an earlier script**: it stays on the server. Start empty, or give things names that no earlier run used.
- **A phone's keyboard**: a lower screen isn't one. The keyboard lies over the page, and what it hides there goes under "For a person".
- **A download that fails**: abort its request with `device.route`, on a device made with `{ serviceWorkers: "block" }`: otherwise the Service Worker may answer from its cache, and nothing fails.
- **A button with `aria-disabled`**: `click()` waits for it until the time is up. Press it with `click({ force: true })`.

### A slow connection

`await connectSlowly(url)`, in [`slow-connection.ts`](scripts/app/slow-connection.ts), puts a slow line in front of the server at `url`, which can also be cut. The browser's own slow network doesn't reach what the Service Worker loads. Open the `url` that it returns in place of the server's, and call its `stop()` at the end. The speed is 1.6 Mbit/s; another comes as the second argument.

- Use a device of its own. One that has used the server's address brings only its cookie, which holds for every port, without its stored data or Service Worker.
- The answers share the line, compressed with gzip, which gives about the size that Cloudflare's compression does. What the page sends isn't slowed, and no delay is added to a request: Lighthouse's slow 4G, which the speed is from, also has 150 ms for each round trip.
- `cutAfter(bytes)` lets that many more bytes through, compressed and of all answers together, then breaks every connection once. It returns when that has happened: never, if fewer bytes come. The next requests go through again.
- The files that the Service Worker downloads after the first visit count too. Look which request failed, with `tab.waitForEvent("requestfailed")`, before you say what a cut did.

### Typing through an IME

`fill` and `keyboard.type` never start a conversion. Japanese given to `keyboard.type`, or to `typeAtEnd`, arrives like the commit of one, letter by letter; only Latin letters arrive as keys. These, in `input.ts`, start one, in the field that has the focus:

- `compose(tab, "にほん")` shows the text as being converted. Call it again as the text changes; `""` cancels, as Esc does.
- `commit(tab, "日本")` ends the conversion with that text.
- `imeKey(tab, "Enter")` presses a key that belongs to the IME (`keyCode` 229). The app must do nothing else with it.

Browsers send the Enter that ends a conversion at different moments, so try both orders:

- **Chrome**: during the conversion (`isComposing` is true): `compose`, `imeKey`, `commit`.
- **Safari**: after it has ended (`isComposing` is false): `compose`, `commit`, `imeKey`.

This shows how the app takes the events, not how a real keyboard sends them. When an item depends on that, list a conversion on an iPhone, an Android phone and a Mac under "For a person".

## How the scripts know the app

A script that goes through the whole app reads how to do that from a TypeScript file of the project, such as `.agents/project/audit-usability/tour.ts`: how the app is built, started and signed in to, and its screens or actions. Its `--help` gives the form, and without the file it stops and says what it lacks. The file imports nothing of the skills, and uses Playwright directly or functions of the project's own.

Short values stand in `.agents/project/settings.json`, as [What a project sets](../working-rules/SKILL.md#what-a-project-sets) lists.

## What a job or a request uses

On Cloudflare Workers, `countUsage(env)` of [`scripts/usage.ts`](scripts/usage.ts) wraps the D1 and R2 bindings, whatever their names, and counts what counts towards Cloudflare's limits. In a temporary test of the Worker, give the `env` that it returns to the Worker, then print its `usage`. When an agent runs Vitest without naming the reporter (`--reporter=default`), it hides what a passing test prints. Delete the test at the end.

- `queries` counts a batch as one, `statements` each statement in it. Look on Cloudflare's page which of the two a limit means.
- The rows are those that the local D1 reports. `uncounted` lists the statements whose rows it couldn't count.
- Time and memory on this machine say nothing about Cloudflare's. For CPU time, count what grows with the data and list the measurement for a person. `audit-performance` measures it on this machine, to compare requests with each other.
- With Cloudflare's Vite plugin, `runDailyJobs(url, time)` of [`daily-jobs.ts`](scripts/app/daily-jobs.ts) runs the scheduled job of a running server, as at that time.
- The names in `r2` are the Worker's calls. Cloudflare's pricing page says which class each one belongs to.

## The server alone

For `curl`, or to look around, start the server by hand, with a free port of your own.

- Have a taken port stop your server instead of moving it to another one, as Vite's `--strictPort` does. When the app's port can't be chosen, only one agent at a time can run it: see first that nothing answers there.
- Started with `node <the tool's file>`, it stops when you kill its process; killing `npx` or `npm run` leaves the server behind it running. Check at the end that the port no longer answers.
