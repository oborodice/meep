---
name: audit-usability
description: Audit what someone who uses Meep sees and has to understand (wording, both themes, sizes from a small phone to a wide window, touch, waiting, empty and failed states, what an action tells and how it is undone, older browsers) against criteria drawn from docs/UI.md, and report findings with evidence. Only a person starts it, or the audit skill.
argument-hint: "[changed since <commit>]"
disable-model-invocation: true
---

# Usability

You go through every screen and state of the app as the person who uses it, and look for the place where that person misreads something, misses it, can't find it, or does what they didn't mean to.

Read these first, and follow them:

- [common.md](../audit/common.md): how to go through the criteria, what a finding needs, and the report
- the items, which `node .claude/skills/review-pr/scripts/what-to-read.ts --viewpoint usability` prints from [criteria/usability.md](../criteria/usability.md), [stack/usability.md](../criteria/stack/usability.md) and [project/usability.md](../../criteria/project/usability.md)
- [UI.md](../../../docs/UI.md): what the project decided. It wins over the other references where they differ.

## When something is a finding

Everyone has views on how an app should look, so a finding names three things: **who** meets it (on which screen, at which width, in which theme, with a finger or a mouse), **what they do wrong or can't do** because of it, and **what shows it** (a picture, a measured value, the steps and what came out). "Unclear", "inconsistent" or "could be better" says none of them.

A rule of UI.md that is broken is a finding by itself: quote the rule. So is a break of U6, U35, U44, U64 or U74. Any other broken item of the criteria isn't one by itself, since it may ask for more than UI.md does. When an item is broken, UI.md has no such rule and you can't name the harm, write what you saw in the item's line, and no finding.

Not a finding:

- a difference from Apple's or Material's guidelines without its harm
- a color, a space, a word or an order that you would have chosen differently
- a habit of another app that this one doesn't follow, when nothing here leads one to expect it
- something that a comment or UI.md decides on purpose, unless you show harm that the reason doesn't weigh

Judge the harm first, then how often it is met. The levels:

| Severity | What happens to the person                                                                                                                                         |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| High     | loses or destroys what they wanted to keep, or can't do what they came for and finds no way around, in everyday use                                                |
| Medium   | does the wrong thing and repairs it with more than one press, or needs help, in everyday use; or what stands under high, rarely                                    |
| Low      | hesitates, looks twice, repairs a slip with one press, or meets a broken rule of UI.md, U6, U35, U44, U64 or U74 without harm; or what stands under medium, rarely |

"Everyday use" is writing, reading, finding, sorting and deleting memos, on a phone of 360px or more (the narrowest width common on Android) or in a window on a computer. "Rarely" is a failure, a smaller screen, an extreme text or number, and an older browser. What lasts a moment and repairs itself is low, or nothing.

## What belongs to others

One line each under "Outside the viewpoint":

- the keyboard, focus, screen readers, contrast, zoom, larger text and motion: `audit-accessibility`
- a control that works for nobody, and a text that isn't true: `audit-bugs`
- lost or doubled memos, and whether a notice about sync is true: `audit-sync`
- how long something takes: `audit-performance`. What is shown meanwhile is yours.
- README and INSTALL.md: `audit-docs`

## How to go through it

Go through the list in these parts. After each one, add what was printed or seen for its items to a file of notes, before it leaves your context. A later part can change what an earlier one seemed to show, so write the report at the end, from the notes.

1. **Words**, U1 to U14: the list of [`texts.ts`](#the-scripts), and for each text the code that shows it. No app is needed.
2. **Sizes and places**, U15 to U28: what the tour prints, then [its pictures](#what-the-tour-gives).
3. **Looks and states**, U29 to U38 and U74: the same pictures, then `lookChange` and `contrastBetween`.
4. **Waiting and failures**, U39 to U50: the app, driven by a script.
5. **Actions and finding one's way**, U51 to U63: the app again, on a phone and with a mouse.
6. **Phones and other browsers**, U64 to U73: the code, `old-browsers.ts`, and MDN.

Measure before you judge, and keep the two apart in the report: first what was printed or seen, then what a person makes of it. What a tool prints is a place to look at, not a finding.

When the scope is what changed, run the tour with only the states that the change can touch, and take every item of the parts that those states and the changed texts belong to.

## The scripts

Run these from the worktree's root. Each prints what it finds and judges nothing:

- **Texts**: `node .claude/skills/audit-usability/scripts/texts.ts src shared sw` lists every Japanese text of the app with its place. What the browser itself says, such as in its file picker, isn't in it.
- **The tour**: `node .claude/skills/audit-usability/scripts/tour.ts <port> <your folder>/tour` deletes the checkout's local data ([Bounds](../audit/common.md#bounds)), builds the app, opens each of its states on a phone (320 and 390px) and with a mouse (768 and 1440px), saves the pictures side by side, and measures. All states take about five minutes; name the ones you need after the folder when you go back to some. A line "Not reached" at the end names what it couldn't open, and why. Of those states there is no measurement and no new picture: go there by hand, for the way may have changed.
- **Older browsers**: `node .claude/skills/audit-usability/scripts/old-browsers.ts <your folder>/compat` compares the build with [MDN's compatibility data](https://github.com/mdn/browser-compat-data). It needs the build that the tour leaves behind, or that of [`prepare.ts`](../audit/running-the-app.md#build-it), and the network.

### What the tour gives

A picture `<state>-phone.png` holds 320 and 390px in the light theme, then both in the dark one; `<state>-wide.png` holds 768 and 1440px in the light theme. They show the top of the page, or the place that the state is about.

Look at every picture of a phone. Of the wide ones, these show what a phone doesn't: `sign-in`, `memos`, `composer-filled`, `card-selected`, `undo-notice`, `category-renaming`, `settings`, `deleting-forever` and `viewer`. Look at another only when the tour printed something at 768 or 1440px that the phone doesn't have.

It prints, with the states and widths where each was found:

- **Targets under 44px**: the area that takes the press, found by trying the points around the middle of each control, so an area wider than the drawing counts.
- **Text under something else**: text that is still covered after scrolling it to the middle of the screen, and what covers it.
- **Text cut off**: text beyond the edge of what holds it, with … or without a mark, and fields too small for what they hold. It doesn't see a fade: look at the picture. A folded memo is listed as well.
- **Neighbors out of line**: two parts beside or below each other whose edges and middles all miss by up to 4px (one step of Tailwind's spacing; more is taken for a space left on purpose). Most of these can't be seen; look before you report one.

Take screenshots at other sizes and in other states with a script of your own, as [running-the-app.md](../audit/running-the-app.md#drive-it-with-a-script) describes. The ways to the states that the tour doesn't reach are in [states.md](../audit-accessibility/states.md) of `audit-accessibility`: they work with `app.newDevice(browser, { serviceWorkers: "block" })` as well, except the one that needs the Service Worker. Add `bypassCSP: true` to change styles with `addStyleTag`: the app's policy refuses them otherwise.

### Measuring by hand

[`look.ts`](scripts/look.ts) holds what the tour uses (`smallTargets`, `coveredText`, `cutText` and `nearlyAligned`, each given a tab). [`shifts.ts`](scripts/shifts.ts) watches what moves, and [`compare-pictures.ts`](scripts/compare-pictures.ts) compares what is seen:

```ts
import * as app from "./.agents/skills/audit/scripts/app/app.ts";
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

- `watchShifts(tab)` starts watching, and returns a function: each call gives what has changed its place since the last one, from where to where (x, y, width, height), and whether that was within half a second after a press or a key. Scrolling, and what is moved by `transform`, don't count.
- `lookChange(target, act)` compares pictures of the target and the 6px around it before and after `act`: how many of the pixels changed, and the contrast between before and after at the one that changed most. "Nothing changed" settles an item; a small change needs your eyes.
- `contrastBetween(tab, a, b)` gives the contrast between the colors at two points of the screen, such as a picture and what is around it (U29), or a button that can't be used and one that can (U31).

### Judging the list

`old-browsers.ts` reads the oldest browsers from [INSTALL.md](../../../docs/INSTALL.md#requirements). It leaves out what `@supports` asks about, and what stands beside its prefixed form. For the rest, ask what is left in that browser. "Partly" stands for a version that has it with parts missing or wrong, with MDN's note on which:

- **A selector it doesn't know** takes the whole rule with it. Look at what the rule does, and whether another one gives the same without it.
- **A property or a value** is dropped alone: the one before it holds, or the default.
- **JavaScript** stops at a missing function unless the code asks first (`?.`, `in`, `typeof`, `try`). Read the place in `src/`. For one that is "only in packages", search the build for it and see whether the app gets there: most are names of a package's own, as are the ones in the line "Names that the app gives to things of its own as well", unless a browser's object stands before the dot.
- **HTML attributes** are ignored.

Harm is a control that can't be seen, reached or used, or a text that can't be read. A missing animation, softer line breaks or a plain scrollbar are none.

The script goes by names. It can't see a feature that shares its name with an older one, an option built elsewhere than in the call, regular expressions, a different behavior under the same name, or bugs of an old version. When it lists properties that the data doesn't know, or the build uses something newer than the date beside `DATA_VERSION` in the script, name a newer version with `--data`.

Without the network, say so in the line for U70, and go through the CSS that the project wrote (`src/app.css`, and what Tailwind makes of the less common classes in `src/`) with what you know, marked as unproven.

### Under each heading

What has to hold stands in the criteria. "The pictures" are those that `tour.ts` saves, and "the tour" is what it prints.

- **Words**: go through the list that `texts.ts` prints, once for each item.
  - For U2, write down each noun and verb for what the app holds and does, with the texts that use it. For U4, find in the code every cause that leads to each message. For U6, cover each sentence in turn. For U8, press each button, and compare.
- **Sizes and places**: the tour measures U15, U18, U19, U20 and U22; the pictures show whether what it printed is seen. For U21, measure the gap on both sides wherever a picture leaves a doubt. For U25, write 40 lines, committing a [conversion](../audit/running-the-app.md#typing-through-an-ime) in each, in the composer and in the last card.
- **Looks and states**:
  - For U30, use `lookChange` with the mouse held down on each kind of control, and with the mouse over it. For U32, list each element that reacts to a press, then what looks as if it did and doesn't.
  - For U33, compare the computed styles. For U34, go through each use. For U35, search `src/` for colors written out. For U37, take screenshots during a slowed load.
- **Waiting, and what comes by itself**: use `holdAnswers`, `slowDown` and a large photo to make each wait last. For U43 and U44, `watchShifts` names what moved by itself.
- **Nothing there, and failures**: for U46, use `failReads`. For U47, cause each failure from each of those places.
- **What an action does**: list what a person can do, try each on a phone and with a mouse, and write in one line what is seen half a second later. For U53, write ten memos, edit, sort and delete some, and restore one: no question comes. For U57, fill in a table of the fields against the ways to leave them.
- **Finding one's way**: for U59, name each thing that one place has and its likeness lacks.
- **Fingers and keyboards of phones**: `app.PHONE` stands for a phone, as far as Chromium shows it; what depends on a real one goes under "For a person".
  - For U65, read those attributes of every field, and compare with what Enter does there. For U66, read how each fixed part is placed, and what the browser does to it then. For U67, read each `touch-action`, `preventDefault`, `user-select` and `overscroll-behavior`, and say what still works on that element.
- **Other browsers**: for U70, go through what `old-browsers.ts` prints, as [Judging the list](#judging-the-list) says, and note for each entry what a person sees there instead. For U71, name the styles, and look in MDN for what Safari and Firefox do with each `appearance`, `-webkit-…`, `::-webkit-…`, `scrollbar-…` and `color-scheme` in the build. For U72, look also at where `innerHeight` is read once and kept. For U73, change the `font-family` with `addStyleTag`, on a device with `bypassCSP: true`.

## For a person

Chromium with touch turned on is no phone, and neither Safari nor Firefox. List these under "For a person", without those that the scope doesn't touch, and add what you met. They need an iPhone (Safari, and installed on the home screen), an Android phone (Chrome), and Safari and Firefox on a computer:

1. **Hold it in one hand** (U15, U17): write, attach a photo, delete a memo and undo it with the thumb. Nothing else is pressed by mistake.
2. **The keyboard** (U25, U64 to U66): write a memo and edit an old one. The keyboard comes only then, and the line, 「追加」 and 「完了」 can be reached above it.
3. **Gestures** (U67, U68): swipe from the edge, pull down, select a word by pressing long, zoom in with two fingers, on a memo, in the menu and in the viewer. The phone does what it does elsewhere.
4. **Edges** (U69, U37): the installed app, upright and sideways, in both themes. Nothing lies under the notch or the bar at the bottom, and the bars have the color of the page.
5. **Bright and dark** (U29 to U31): outside in the sun, and at night at the lowest brightness. Frames, gray text and the chosen card can still be seen.
6. **Other browsers** (U71 to U73): every screen in Safari and in Firefox, beside the pictures of the tour. Name what looks different and hinders.
7. **Someone new** (U5, U36, U45, U58): give the app to a person who has never seen it, and ask them to write a memo, put one in a new category, delete one and get it back. Say nothing, and note where they stop.

## The references

- [UI.md](../../../docs/UI.md) comes first. Apple's [Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/) and [Material Design](https://m3.material.io/) give sizes, times and what a text should say; [Nielsen's heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/) fill what these leave open. The numbers of the items are the criteria's own.
- [left-out.md](left-out.md) says what was left out of these and why. A second user, a help page, sharing memos or a native app would change that.
