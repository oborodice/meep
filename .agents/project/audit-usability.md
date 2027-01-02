# Usability: Meep

What holds here beyond the [audit-usability](../skills/audit-usability/SKILL.md) skill, by its headings. An entry is a memo, and a group a category. The field for a new entry is the composer, where 「追加」 adds it, and an old entry is a card, where 「完了」 finishes it.

- The UI document is [UI.md](../../docs/UI.md), and the project's own criteria are in [criteria/usability.md](criteria/usability.md). [left-out.md](audit-usability/left-out.md) says what they leave out.
- "Everyday use" is writing, reading, finding, sorting and deleting memos.
- Lost or doubled memos, and whether a notice about sync is true, belong to `audit-sync`.

## The scripts

- **Texts**: the folders of the app are `src shared sw`.
- **The tour** reads from [`tour.ts`](audit-usability/tour.ts) how Meep is started and which states it has. All of them take about five minutes; name the ones you need after the folder when you go back to some. A line "Not reached" at the end names what it couldn't open, and why. Of those states there is no measurement and no new picture.
- **Older browsers**: `old-browsers.ts` needs the build that the tour leaves behind, or that of [`prepare.ts`](audit/running-the-app.md#build-it). It reads the oldest browsers from [INSTALL.md](../../docs/INSTALL.md#requirements), which [settings.json](settings.json) names.

### What the tour gives

A picture `<state>-phone.png` holds 320 and 390px in the light theme, then both in the dark one; `<state>-wide.png` holds 768 and 1440px. Of the wide ones, these show what a phone doesn't: `sign-in`, `memos`, `composer-filled`, `card-selected`, `undo-notice`, `category-renaming`, `settings`, `deleting-forever` and `viewer`. It prints what the four functions of `look.ts` found, with the states and widths. For U19, two categories have names that differ only in the last letter, and for U20, these names, a memo and a memo in the trash hold a long word without a place to break.

The ways to the states that the tour doesn't reach are in [states.md](audit-accessibility/states.md): they work with `app.newDevice(browser, { serviceWorkers: "block" })` as well, except the one that needs the Service Worker. The app's policy refuses styles without `bypassCSP: true`.

### Measuring by hand

```ts
import * as app from "./.agents/project/audit/scripts/app.ts";
import {
  contrastBetween,
  lookChange,
} from "./.agents/skills/audit-usability/scripts/compare-pictures.ts";
import { watchShifts } from "./.agents/skills/audit-usability/scripts/shifts.ts";

const server = await app.startServer(4473); // a free port of your own
const browser = await app.startBrowser();
const device = await app.newDevice(browser, { colorScheme: "dark" });
const tab = await app.openTab(device, server.url);
await app.signIn(tab);

const shifts = await watchShifts(tab);
await app.write(tab, "牛乳を買う");
console.log(await shifts());

const settings = tab.getByRole("button", { name: "設定", exact: true });
console.log(await lookChange(settings, () => settings.hover()));
console.log(await lookChange(settings, () => tab.mouse.down()));
console.log(await contrastBetween(tab, [600, 300], [610, 300]));

await browser.close();
await server.stop();
```

### Judging the list

- The 4px of `nearlyAligned` are one step of Tailwind's spacing.
- Without the network, go also through what Tailwind makes of the less common classes.
- The app's code is in `src/`, and the CSS that the project wrote is `src/app.css`.
