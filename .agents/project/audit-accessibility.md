# Accessibility: Meep

What holds here beyond the [audit-accessibility](../skills/audit-accessibility/SKILL.md) skill, by its headings. An entry is a memo, a group a category, and the password the passphrase.

- The document on the UI is [UI.md](../../docs/UI.md), and the project's own criteria are in [criteria/accessibility.md](criteria/accessibility.md). [left-out.md](audit-accessibility/left-out.md) says what they leave out.
- The screens and states to go through, and how to get to each, are in [states.md](audit-accessibility/states.md).

## Trying things out

```ts
import * as app from "./.agents/project/audit/scripts/app.ts";
import * as a11y from "./.agents/skills/audit-accessibility/scripts/accessibility.ts";
import { announced } from "./.agents/skills/audit-accessibility/scripts/announcements.ts";
import { contrast } from "./.agents/skills/audit-accessibility/scripts/contrast.ts"; // and contrastOnPicture
import { contrastBetween } from "./.agents/skills/audit-usability/scripts/compare-pictures.ts";

const server = await app.startServer(4473); // a free port of your own
const browser = await app.startBrowser();
const device = await a11y.newWatchedDevice(browser, app.IN_JAPAN); // with options: { ...app.IN_JAPAN, … }
const tab = await app.openTab(device, server.url);
await app.signIn(tab);

await app.composerField(tab).focus();
await tab.keyboard.type("牛乳を買う");
console.log(await a11y.press(tab, "Control+Enter"), await announced(tab));
for (let i = 0; i < 10; i++) console.log(await a11y.press(tab, "Tab"));
console.log(await a11y.tree(tab));
console.log(await contrast(tab, "body *"));
console.log(await contrastBetween(tab, [600, 300], [610, 300]));

await browser.close();
await server.stop();
```

### Under each heading

The app's code is in `src/`. For 4.1.3, what announces a message is `LiveRegion`, `announce(` and `ErrorLine`.
