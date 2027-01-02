---
name: audit-sync
description: Audit what happens to memos in Meep when requests fail or get lost, and with several devices, tabs and versions, against a table of operations by failures, and report findings with evidence. Only a person starts it, or the audit skill.
argument-hint: "[changed since <commit>]"
disable-model-invocation: true
---

# Sync

You look for ways that a memo, a category or an image is lost, comes back, is doubled or is shown wrong because something failed on the way, or because another device, tab or version was at work, and for devices that never end up the same.

Read these first, and follow them:

- [common.md](../audit/common.md): how to go through the criteria, what a finding needs, and the report
- [criteria/sync.md](../../project/criteria/sync.md): the table and the items
- [ARCHITECTURE.md](../../../docs/ARCHITECTURE.md): what should happen, above all [Server](../../../docs/ARCHITECTURE.md#server) and [Client data and sync](../../../docs/ARCHITECTURE.md#client-data-and-sync)

## What is right

The [criteria](../../project/criteria/sync.md) say it. Above all:

- What the person wrote reaches the server in the end, unless they deleted it or were told that it didn't (N4, E1).
- Text that is still being typed counts too (E4). How much of it goes with a tab is for H1 to say.
- When every device is online and nothing is waiting, all of them and the server hold the same (E3).
- That the last change to arrive wins (D2), except for images, and a deletion over everything (D3), is decided: that the other change is gone is no finding, but that the devices then differ is one.

## Trying things out

Read the code for an item first and write down the order of events that would break it. Then make that order happen, in the cheapest way that can show it:

- **What the server does with a request** (sent twice, late, from two devices): a temporary test, `worker/audit-sync.integration.test.ts`, written like the ones beside it: `npx vitest run --project worker --reporter=default worker/audit-sync.integration.test.ts`. `patchRaw` in `worker/test/memos.ts` and `putRaw` in `worker/test/categories.ts` take a `changeToken`, so the same one twice is a resend, and `onOtherDevice` in `worker/test/api.ts` acts as a second device.
- **An exact order of events inside one device**: a temporary test, `src/lib/sync/audit-sync.integration.test.ts`, written like `sync.integration.test.ts` beside it: `npx vitest run --project device --reporter=default src/lib/sync/audit-sync.integration.test.ts`.
  - The answers come from `server` (`shared/test/server.ts`): throw for a lost request or answer, wait for a `gate` to act in between.
  - `failWrites` makes the storage full, and `openNewerVersion` acts as a newer version.
  - For a second tab, call `vi.resetModules()` and load again, as `src/lib/auth/sign-out.integration.test.ts` does; the two share the storage and the locks, but messages between them only arrive through `browser.otherTabs`.
- **The whole app, with real tabs, devices, a Service Worker and an old version**: a script on the built app, as [trying-out.md](trying-out.md) describes.

A test shows what the code does with an order you made; say in the finding how that order comes about in use.

### Under each heading

What has to hold stands in the criteria. What to run for it:

- **Closed halfway**: for H1, [`leave-while-typing.ts`](trying-out.md#leaving-while-typing) tries whether a write begun as the page goes is finished.
- **Old version**: the released versions are the tags. `git diff <tag> HEAD -- shared src/lib/sync src/lib/storage src/lib/auth sw` shows what an old tab does differently; when that is empty, V2 needs no run. [An old version](trying-out.md#an-old-version) says how to try V2, and what to do where that isn't possible.
- **What the person is told, and the end**: [a script](trying-out.md#operations-at-random) does E3 from a seed: run it with several.

### For a person

Chromium on a computer doesn't show how a phone stops an app, or what Safari and Firefox do. List these under "For a person", without the ones that reading has settled, and add what your findings call for. They need a Meep deployed for testing, a second device to compare with, and the app installed on the phone.

1. **Leaving while typing** (H1): on an iPhone, edit a memo and at once lock the phone; again, and switch to another app; again, and swipe the app away. Open it each time: is the text there, and on the other device?
2. **Leaving while sending** (H4, H6, N7): on a slow mobile connection, attach three photos and lock the phone at once. Unlock it a few minutes later: are the photos on the other device, and does the notice go?
3. **Sending after closing** (H5): online, type in a memo and close the app at once: without opening it again, the text should reach the other device. Then in airplane mode, write a memo and close the app, then go online without opening it. On Android the memo should reach the other device; on an iPhone it should when the app is opened again.
4. **Changing networks** (N6): write while going from Wi-Fi to mobile data, and on a Wi-Fi without internet access.
5. **Updating** (V5): with the app open and a memo unsent, deploy a new build, then press 「更新する」 on the phone.
6. **Storage that Safari clears** (S6): sign in with Safari on a Mac or an iPhone without installing the app, leave the site for more than a week while using the browser for others, then open it: does it ask to sign in or bring everything back?

## The references

- There is no outside standard for an app's sync, so the table in the criteria is our own, and `docs/ARCHITECTURE.md` says what should happen. [Go et al.](https://www.usenix.org/conference/fast15/technical-sessions/presentation/go) tried popular apps in the same way, with a cut network, a crash and a power loss, and found lost and damaged data. [left-out.md](left-out.md) says which cells were left out and why; a way to move a memo to another category would change that.
- What browsers do with tabs that are hidden, frozen or dropped (H1, H6): [Page Lifecycle](https://developer.chrome.com/docs/web-platform/page-lifecycle-api), chosen because it says which events are sure to come before a tab goes. It is by the makers of Chrome, who proposed the last two states.
- What browsers do with storage, from MDN, chosen because it covers several browsers:
  - [IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB): what becomes of a write when the browser closes, and how an old tab meets a newer version of the database (H1, H2, V4, S5)
  - [Quotas and eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria): what a full storage does, and when a browser deletes what an app stored (S1, S4, S6)
