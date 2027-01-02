# Sync

The table crosses what a person does with what goes wrong. Each cell names the items that answer it; "–" can't happen, or is another cell's or another specialist's, as [left-out.md](../../skills/audit-sync/left-out.md) explains. The items are Meep's own. Check an item for every operation whose row names it, unless two take the same path through the code; say so then.

|                                  | Not sent | Sent twice or late | Closed halfway | Another tab | Another device | Old version | Storage        |
| -------------------------------- | -------- | ------------------ | -------------- | ----------- | -------------- | ----------- | -------------- |
| Write a memo                     | N1–N7    | R1–R4              | H1, H2, H5     | T1, T5      | D5, D6, D9     | V1–V5       | S1–S3, S6      |
| Edit its text                    | N1–N7    | R1–R4              | H1, H2, H5     | T1–T3       | D1, D2, D8     | V1–V5       | S1–S3, S6      |
| Move to the trash, undo, restore | N1–N5    | R1–R4              | H2, H5         | T1, T3      | D1, D3, D6     | V1–V3       | S1–S3, S6      |
| Delete for good                  | N1–N5    | R1–R4              | H2, H5         | T3          | D3             | V1–V3       | S1–S3, S6      |
| Attach or remove an image        | N1–N7    | R1–R5              | H2, H4, H5     | T1–T3       | D2, D3, D5     | V1–V5       | S1–S3, S6      |
| Add or rename a category         | N1–N5    | R1–R4              | H1, H2, H5     | T1–T3       | D2, D4         | V1–V3       | S1–S3, S6      |
| Delete a category                | N1–N5    | R1–R4              | H2, H5         | T3          | D4             | V1–V3       | S1–S3, S6      |
| Receive changes, show an image   | N8, N9   | R6                 | H3, H6         | T4, T5      | D5–D11         | V1–V3       | S1, S2, S4, S5 |
| Sign in or out                   | N10      | R7                 | H3             | T6, T7      | –              | V1, V5      | S4, S6         |

## Not sent

Offline, the request lost, or an answer that says no: when sending, and also when receiving changes or loading an image (N8, N9). `shared/send.ts`, `shared/api.ts`, `src/lib/sync/{sync,after-closing}.ts`, `src/lib/images/{load,loaded-image.svelte}.ts`, `sw/`.

- **N1**: Everything works offline as it does online, and is still there after a reload. Do each operation offline, reload, go online: it arrives once, with every field. Look for anything that asks the server first.
- **N2**: Several operations on one thing before any of them is sent end as the last one: write, edit, trash; write, then delete; attach, then remove; add a category, write in it, delete it. Nothing is sent for what was undone, and nothing that was sent stays behind.
- **N3**: The order of sending never lets another device see something that points to what isn't there yet, also when more is queued while sending.
- **N4**: For each answer that can come back (400, 401, 403, 404, 408, 409, 413, 429, 5xx, a lost connection), the change is kept or dropped as ARCHITECTURE.md says, and what comes after it isn't held up for good. For what is dropped, say how the device and the server then differ, and whether anything repairs it.
- **N5**: Nothing that the app lets a person do is refused with a 400. Compare every check in `worker/` with what the app can store: lengths and counts at each limit and one over it, times from a wrong clock, positions, IDs, and combinations that arise when changes are merged.
- **N6**: Sending starts again by itself in each case: back online, back in front, the timer, a new change, the next start, and the Service Worker. Look at what happens when one attempt starts while another runs, and in browsers without Background Sync.
- **N7**: A request that never gets an answer is given up and frees what it holds. A slow line that needs longer than the limit still gets through in the end, or the person learns that it doesn't: 2 MB of image, and a page of memos on a new device.
- **N8**: Receiving that fails at any step (categories in, memos not; received, not stored) is taken up again without a gap.
- **N9**: An image that can't be loaded now is shown as missing, and appears by itself later.
- **N10**: When a device's sign-in has ended (401), nothing written is lost: text being typed, waiting saves and the outbox are still there after signing in again, and are sent. The same with a sign-out that fails, or that finds something unsent. The exception is a 401 after a sign-out was begun, while no later answer has shown that it didn't happen: it deletes everything, as [ARCHITECTURE.md](../../../docs/ARCHITECTURE.md#client-data-and-sync) says.

## Sent twice or late

The answer lost, the same change from two places, or a request that arrives after a newer one. Also a change that is received twice, or after a newer one (R6). `worker/synced.ts`, `worker/app/`, `src/lib/sync/sync.ts`, `shared/db/received.ts`, and how `shared/db/outbox.ts` remembers an attempt.

- **R1** ([ARCHITECTURE.md](../../../docs/ARCHITECTURE.md#server)): Send each request again unchanged. The answer says that it succeeded, and nothing is doubled.
- **R2** (same): Do so again when another device changed or deleted the same thing between the two. Try every request the outbox can hold, not only the memo's.
- **R3**: After a lost answer, the person goes on: edits the same field, another field, trashes, restores, deletes. What is sent next holds exactly what changed, and the server ends with what the device shows.
- **R4**: Whatever else in this list happens between the two tries, the second one is still taken for the same change. A request that the device has given up may still arrive, after later ones. What was deleted stays deleted then, also when the deletion came before what it deletes. It is decided that any other older change, such as of the text or a move to the trash, wins over a newer one from the same device in this way, also where another device has changed the same thing in between. The devices and the server still end the same.
- **R5**: What an answer asks the device to do (send an image again) still gets done when that answer is lost, and ends when it can't be done.
- **R6**: Receiving the same change twice, or an older answer after a newer one, changes nothing on the device.
- **R7**: When the answer to signing in or out is lost, the person can go on, and the app doesn't stay in a state that neither side agrees on. No memo is lost, except as N10 says. However signing out goes, also when another tab doesn't answer or the page closes halfway, it ends with one of the two outcomes that [Client data and sync](../../../docs/ARCHITECTURE.md#client-data-and-sync) names.

## Closed halfway

A tab that is closed, reloaded, dropped, frozen or crashes, and a phone that is locked. `src/lib/memos/memos.svelte.ts`, `src/lib/memos/undo-offer/{image-removal,removed-images.svelte}.ts`, `src/lib/memos/drafts.svelte.ts`, `src/lib/storage/`, `shared/take-up-just-typed.ts`, `src/lib/sync/after-closing.ts`, `sw/send-left.ts`, `src/lib/auth/{session.svelte,sign-out,unfinished-sign-out}.ts`.

- **H1**: For each place where a person types (the composer, a card, a category's name), say how much is lost at most when the tab is closed, reloaded, put in the background and dropped there, or crashes. Right is a moment's typing at most. More is right only where E4 or a comment in the code says so. Text and images in the composer count too: they are saved with every change, but a write waits while received memos are being stored. Don't take it for granted that a write begun as the page goes is finished: [it may never be](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB#warning_about_browser_shutdown). What counts is which events [Page Lifecycle](https://developer.chrome.com/docs/web-platform/page-lifecycle-api) promises.
- **H2**: What belongs together is written together: the thing and its place in the outbox, a memo and its images, a category and the memos in it. Find every operation that takes more than one write, stop between them, and say what is left. What changes or deletes a memo or a category also removes the text that `keepUnsaved` kept for it, as [Client data and sync](../../../docs/ARCHITECTURE.md#client-data-and-sync) says.
- **H3**: The same between the device and the server: sent but not taken off the outbox, received but not stored, and every step of signing in and out.
- **H4**: An image that is being made smaller or saved when the page goes: afterwards the memo has it, or visibly doesn't. No memo points to an image that is nowhere, and no image stays that neither a memo nor a half-written memo has.
- **H5**: What is waiting when the last tab closes, text typed right before included, is sent by the Service Worker at once. When the tab closed offline or while sending failed, the outbox is sent later where the browser has Background Sync, and at the next start elsewhere. These wait for the next start: a memo left empty, unless the page still managed to queue its deletion; an image removed right before closing; and what first fails to send after the tab has closed.
- **H6**: A tab that is frozen, or put aside for the back button, holds its locks and its connection to the storage. For each lock and connection, say who then waits and for how long: another tab's sending and receiving, signing out, an update. Nobody waits for good without being told what holds it up. When the tab runs on, it shows the present state and writes nothing old.

## Another tab

Two tabs of one device share the storage, the locks and the sign-in, but each has its own lists. `src/lib/sync/other-tabs.ts`, `shared/change-notice.ts`, `sw/send-left.ts`, `src/lib/storage/{edit,card,shared}-locks.ts`, `src/lib/auth/session.svelte.ts`.

- **T1**: Each operation in one tab shows in the other without a reload, and so does what the other one received: text, images, the trash, categories, the marks and notices about sending.
- **T2**: Both tabs change the same memo or category within the time before saving. Different fields both stay. For the same field the last one wins in both tabs and in the storage. Images are the exception: what each tab attached stays and what each removed goes. Text that is typed but not yet saved, or being converted, isn't replaced. What the other tab saves after that shows, also in a card with the cursor in it.
- **T3**: Something is deleted in one tab while the other edits it, waits to save it, attaches an image to it, offers to undo or asks to confirm. It stays deleted everywhere, and the keys typed next change nothing else. Whoever was typing in a memo is told that it went, except in the cases that the comment on `followTypedMemo` (`src/lib/memos/TypedMemoGone.svelte`) names. What was only looked at may go without a notice.
- **T4**: One tab at a time sends, and one receives on the timer. Another takes over when that one is closed, hidden, outdated or signed out.
- **T5**: A message that comes while a tab is still loading, twice, in another order, or about something that has changed again leaves the tab showing what is stored. Tabs are told only after the write has succeeded.
- **T6**: Signing out in one tab while another is typing, waiting to save, sending, receiving or can't save: nothing written before the count goes without the question, apart from what E4 lets go, the question counts right, and nothing is written back afterwards. Go through what each step does when the other tab acts just before and just after it.
- **T7**: A sign-in that ended is found by one tab first. The others, and signing in again in any of them, lead every tab back to work without losing what was typed, except as N10 says.

## Another device

Two devices share only the server. `applyRemoteMemos` and its neighbors in `shared/db/received.ts`, `applyOutsideChanges` in the stores, `worker/`.

- **D1**: Two devices change different fields of one memo, offline or at once: both changes stay, on both devices. Go through every pair of operations on a memo.
- **D2**: Two devices change the same field: the last to arrive wins, and both show it. Images are the exception: what each device attached stays and what each removed goes, in either order of arriving, also above the limit for one memo. Work out what counts as one field, such as a whole category, and what is lost there that a person wouldn't expect.
- **D3**: One device deletes a memo while the other edits it, restores it or attaches an image, in either order of arriving, and with the other one offline. It stays deleted, on every device, and nothing of it stays on them.
- **D4**: One device deletes a category while the other writes in it, renames it, restores a memo from it or has it open. The memos end where ARCHITECTURE.md and the confirmation say, the same everywhere. And both add a category at once.
- **D5**: A memo whose image isn't on the server yet, or no longer: the device that has the image sends it, the others show it once it is there. Take in the daily cleanup of images that no memo has, with a device that was offline for longer than it waits.
- **D6**: A device that was offline for longer than the trash keeps memos. A memo that it moved to the trash meanwhile stays there for the full time, counted from when the server learns of it. What was deleted for good elsewhere is deleted on this device too, also when it was changed or restored on it. What was written new on it arrives.
- **D7**: Clocks that are wrong by minutes or a year, on one device or both. No memo is deleted for good before its time, and all devices still end the same. List every decision that takes a time from a device (order, the trash, text kept right before closing, a memo left empty, old changes in the outbox, a sign-out that isn't finished), and what else a wrong clock does to each.
- **D8**: Changes that arrive while the same memo is being typed in, is waiting to be saved, is being written or is being sent, and at the same moment as a sign-out or a reload. The screen, the storage and the server agree afterwards.
- **D9**: No change is skipped for good. Every write on the server raises `seq`, in one step with the change: the app's API, `/api/v1`, the daily jobs. What a device passes over because it has its own unsent change comes to it again.
- **D10**: Memos moved to the trash through `/api/v1`, and what the daily jobs delete, reach the devices as if another device had done it, also when a device has that memo open or has changed it.
- **D11**: Without anyone touching it, a device in front shows another's change within seconds, and one that comes back (another app, a locked phone, no network) shortly after. That includes the text of a card with the cursor in it, and the cursor stays at the same letters, or near its place when the text both before and after it changed. Only while something waits to be saved, the text is too long to be saved, or a conversion is running do D8 and T2 come first.

## Old version

After a release, open tabs and the Service Worker are still the old one. `shared/build.ts`, `worker/app/build-check.ts`, `src/lib/sync/update.ts`, `sw/sw.ts`.

- **V1**: Every request of an old version is refused before anything else can go wrong with it, and what it held is kept and sent after the update. Go through each request the app and the Service Worker make, signing in and out included.
- **V2**: The new version reads what each released version may have left on the device, in every store of IndexedDB (`meta` holds half-written memos and kept text) and in `localStorage`. Compare the shapes in `shared/db/schema.ts` (`shared/db.ts` up to v0.2.0) at each tag with what the code reads now, and with the check on the server.
- **V3**: An old and a new tab at work at the same time, on the same storage: what one writes the other can read, and doesn't lose a part it doesn't know. The names of locks and channels, and what goes through them, are the same or were renamed on purpose. Take in going back to an older release.
- **V4**: What happens to unsent changes and half-written memos when `DB_VERSION` goes up is what [AGENTS.md](../../../AGENTS.md#hard-rules) says. The old tab lets go of the storage, stops taking input and says so, also when it was typing or saving.
- **V5**: Pressing the update button gets every device to the new version, with what was typed, also in the composer, apart from what E4 lets go. Stop it at each step: offline, the download broken off, another tab updating at once, no Service Worker, a dialog open, an image being made smaller. And a file that the old version loads only when it is needed is still there after the release. Without that press, no code calls `skipWaiting`.

## Storage

Full, blocked, cleared by the browser, or closed under the app. `shared/db/`, `shared/take-up-just-typed.ts`, `sw/send-left.ts`, `src/lib/storage/`, `src/lib/sync/sync-status.svelte.ts`.

- **S1**: For each kind of write in `shared/db/`, such as a memo, a half-written one, a deletion, received changes or the note that sending has started, when it fails: the person is told, what they wrote stays on the screen, and it is written once there is room. For two of them, logging the failure is enough: a received image, which is shown all the same and loaded again the next time, and the note, without which sending goes on.
- **S2**: While writes fail, the rest goes on: reading, sending what is queued, other tabs. A failed write is never announced to other tabs or counted as saved.
- **S3**: When only a part can be written (the image but not the memo, the reverse, one memo of several), the part that can be is kept, and the person is told what isn't (S1). No memo then points to an image that is nowhere.
- **S4**: The browser clears the storage, all of it or one kind: IndexedDB, `localStorage`, the cookie, the caches. For each, with the app closed and with it open: does the device get everything back from the server, does it ask to sign in when it must, and does it ever take "nothing here" for "deleted"?
- **S5**: Reading fails, at the start or later, or the browser closes the connection by itself: the person isn't shown an empty list as if there were no memos, and the app recovers or says what to do.
- **S6**: The app asks the browser to keep its storage. For each supported browser, say what can still be cleared and when, and what is lost with it: only what wasn't sent.

## What the person is told, and the end

What the app says about sending and receiving, and what has to hold after every operation and failure above, for each change to sync. These items stand in no cell of the table. `src/lib/sync/{sync-status,first-receipt}.svelte.ts`, `src/lib/sync/{SyncStatus,SyncButton}.svelte`.

- **E1**: Each notice and mark about sync and storage, such as not sent, waiting for a day, waiting long for another tab, not received yet, can't receive, can't save, outdated or sign in, appears when it is true, in every tab, goes when it no longer is, and the more important one wins when several are true. None says that something is sent or saved when it isn't.
- **E2**: The sync button tells the truth about both halves, sending and receiving, also when pressed while something is running.
- **E3**: Two devices, one of them with two tabs, do a long run of operations at random, with the failures of this list switched on and off at random; then everything goes online and quiet. The storage of both devices and the server hold the same, and every memo that wasn't deleted is there.
- **E4**: Text that is still being typed isn't lost, also before it is saved: in a card, in the composer and in a category's name. It goes only when that memo, or the category that is being renamed, is deleted elsewhere, when a card says that it is too long to be saved, or where a comment in the code says that a draft is dropped on purpose. A category's name that isn't finished may also go with the page or by signing out.
