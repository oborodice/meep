# Trying out typing, timing and size in the whole app

First read `.agents/project/audit-bugs/trying-out.md` in the root of the project, if it exists: it has examples of what this page describes, for that project's app.

[running-the-app.md](../audit/running-the-app.md) says how to build the app and drive it with a script, and describes the functions named below. [`scripts/inspect.ts`](scripts/inspect.ts) adds a look at what the screen doesn't show.

- `await tab.reload()` shows what the device kept.
- `await inspect.countLeftovers(tab)` counts the listeners and elements that are still there after collecting garbage. Images given with `attach` look like a leak in it: [use `paste` or `drop`](../audit/running-the-app.md#drive-it-with-a-script), and take off what each call keeps. `growthBetween` shows [what holds an element](../audit-performance/trying-out.md#memory).
- `await inspect.watchStarted(device)`, before the page is opened, makes `await inspect.countStarted(tab)` count what `countLeftovers` doesn't: the object URLs (`urls`), the elements that an observer still watches (`observed`), and the timers that are still to run, by their time in milliseconds (`timers`). The timer that limits a request can stay after the answer, so an app that asks the server again and again always has some of that time: look at the others. Timers set while `tab.clock` is installed aren't counted.
- Long text (B12) goes in with the clipboard: after `device.grantPermissions(["clipboard-read", "clipboard-write"])`, give it to `navigator.clipboard.writeText` in the page and press `ControlOrMeta+V` in the field. `document.execCommand("insertText")` with thousands of lines takes Chromium itself up to a minute, which looks like a freeze of the app.
- For Svelte's warnings (B42), use the dev server.

## Typing through an IME

[Typing through an IME](../audit/running-the-app.md#typing-through-an-ime) explains the functions and the two orders. In a field that Enter saves, go through both orders, reading the field after each, then press an Enter of the person's own: only that one saves.

Where the steps of undo matter (B7), type with `tab.keyboard`: `document.execCommand("insertText")` sends no `beforeinput`.

## Late answers

Hold the answer that brings data with `holdAnswers`, and load the page. Once it has `arrived`, the answer is on its way: type, delete, change screens. Then `release()` it.

## Images

Give the app several in a row, one by each way it takes them (`attach`, `paste`, `drop`), among them a very long strip from `drawImage`. Wait until all of them show before you go on.

## Time zones, slow devices and phones

- **Another time zone, and a clock of its own**: `newDevice` takes a `timezoneId`. Set the clock with `tab.clock.install({ time })` before the page loads, so reload after it, and move it with `tab.clock.fastForward`, such as past midnight. The server keeps the real time; only the page's clock changes.
- **A slow device**: act between `slowDown(tab)` and the function that it returns.
- **A phone**: on a device made with `app.PHONE`, use `tap()`, a finger instead of a mouse, and type with `tab.keyboard.insertText`.
