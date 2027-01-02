# Cells left out

What the [table](../../project/criteria/sync.md) leaves out, and why. An operation is a row when the app or its API offers it today; a failure is a column when it can happen on a supported browser.

## Operations that don't exist

- **Move a memo to another category**: a memo gets its category when it is written, and the app offers no way to change it.
- **Reorder categories**: a new one goes last; the app has no way to move it.
- **Edit in the trash**: a memo there can only be restored or deleted.
- **Change an image**: an image is attached or removed, never replaced under the same ID.
- **Write through `/api/v1`**: outside tools can only read and move to the trash (D10).

## Cells that can't happen

- **Sign in or out × another device**: each device has a sign-in of its own, and the app offers no way to end another's. One that the owner ends in the database is N10.

## Cells that take another cell's path

- **The request lost, an error answer and offline** are one column: the change stays in the outbox in all three. N4 goes through the answers that are treated differently.
- **Sent twice** and **the answer lost** are one column: the device can't tell them apart, and sends again.
- **Closed halfway while receiving** and **an answer lost while receiving**: the received number is stored with the changes, so both ask again from the same place (N8, H3, R6).
- **Power loss, or a crash of the whole system**: as "closed halfway", since a transaction is written whole or not at all. But a browser reports a write as done up to some seconds before it is on the disk, so the last seconds may be gone. Chrome [advises most sites](https://developer.chrome.com/blog/indexeddb-durability-mode-now-defaults-to-relaxed) to do nothing about it.
- **Undo and restore of a memo**: the same change to the same field. (Undoing the removal of an image writes and sends nothing: the image was only hidden until then.)
- **Emptying a card of its text and "delete for good"**: the same deletion. (A card emptied by removing its images goes to the trash with them.)
- **The Service Worker** has no column: it sends, and takes up kept text, with the same code as a tab, so it is one more tab in T1–T6, H5, R4, V1 and S1 (with no page to tell the person, the kept text stays).

## Left to the others

- **Mistakes on one device with a working connection**: `audit-bugs`.
- **Migrations, the daily jobs by themselves, a D1 that was recreated or set back to an earlier state**: `audit-operations`. What the jobs delete is here as a change from another device (D5, D6, D10).
- **What signing out leaves on the device, and who can read it**: `audit-security` (14.3.1, M4). Here T6 asks only that nothing is lost or written back.
- **How often the app asks the server, and how long receiving thousands of memos takes**: `audit-performance`. Here N7 asks only that it ends.
- **The wording and the look of the notices**: `audit-usability` and `audit-accessibility`. Here E1 asks only that they are true.
