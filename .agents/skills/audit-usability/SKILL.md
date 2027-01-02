---
name: audit-usability
description: Audit what someone who uses the app sees and has to understand (wording, both themes, sizes from a small phone to a wide window, touch, waiting, empty and failed states, what an action tells and how it is undone, older browsers) against criteria drawn from Apple's guidelines, Nielsen's heuristics and what the project decided, and report findings with evidence. Only a person starts it, or the audit skill.
argument-hint: "[changed since <commit>]"
disable-model-invocation: true
---

# Usability

First read `.agents/project/audit-usability.md` in the root of the project, if it exists: it says what holds there beyond this page, such as its document on the UI and its script for the tour.

You go through every screen and state of the app as the person who uses it, and look for the place where that person misreads something, misses it, can't find it, or does what they didn't mean to.

Read these next, and follow them:

- [common.md](../audit/common.md): how to go through the criteria, what a finding needs, and the report
- the items, which `node <skills>/review-pr/scripts/what-to-read.ts --viewpoint usability` prints from [criteria/usability.md](../criteria/usability.md), [stack/usability.md](../criteria/stack/usability.md) and the project's own criteria
- the project's document on the UI, if it has one ("the UI document" below): what the project decided. It wins over the other references where they differ.

## When something is a finding

Everyone has views on how an app should look, so a finding names three things: **who** meets it (on which screen, at which width, in which theme, with a finger or a mouse), **what they do wrong or can't do** because of it, and **what shows it** (a picture, a measured value, the steps and what came out). "Unclear", "inconsistent" or "could be better" says none of them.

A rule of the UI document that is broken is a finding by itself: quote the rule. So is a break of U6, U35, U44, U64 or U74. Any other broken item of the criteria isn't one by itself, since it may ask for more than the UI document does. When an item is broken, that document has no such rule and you can't name the harm, write what you saw in the item's line, and no finding.

Not a finding:

- a difference from a guide without its harm
- a color, a space, a word or an order that you would have chosen differently
- a habit of another app that this one doesn't follow, when nothing here leads one to expect it
- something that a comment or the UI document decides on purpose, unless you show harm that the reason doesn't weigh or, where it breaks an item, any harm

Judge the harm first, then how often it is met. The levels:

| Severity | What happens to the person                                                                                                                                                   |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| High     | loses or destroys what they wanted to keep, or can't do what they came for and finds no way around, in everyday use                                                          |
| Medium   | does the wrong thing and repairs it with more than one press, or needs help, in everyday use; or what stands under high, rarely                                              |
| Low      | hesitates, looks twice, repairs a slip with one press, or meets a broken rule of the UI document, U6, U35, U44, U64 or U74 without harm; or what stands under medium, rarely |

"Everyday use" is what people open the app for, such as writing, reading, finding, sorting and deleting entries, on a phone of 360px or more (the narrowest width common on Android) or in a window on a computer. "Rarely" is a failure, a smaller screen, an extreme text or number, and an older browser. What lasts a moment and repairs itself is low, or nothing.

## What belongs to others

One line each under "Outside the viewpoint":

- the keyboard, focus, screen readers, contrast, zoom, larger text and motion: `audit-accessibility`
- a control that works for nobody, and a text that isn't true: `audit-bugs`
- lost or doubled entries, and whether a notice about sync is true: the project's own viewpoint for these, if it has one
- how long something takes: `audit-performance`. What is shown meanwhile is yours.
- README and the other documents: `audit-docs`

## How to go through it

Go through the list in these parts. After each one, add what was printed or seen for its items to a file of notes, before it leaves your context. A later part can change what an earlier one seemed to show, so write the report at the end, from the notes.

1. **Words**, U1 to U14: the list of the app's [texts](#the-scripts), and for each the code that shows it. No app is needed.
2. **Sizes and places**, U15 to U28: what the tour prints, then [its pictures](#what-the-tour-gives).
3. **Looks and states**, U29 to U38 and U74: the same pictures, then `lookChange` and `contrastBetween`.
4. **Waiting and failures**, U39 to U50: the app, driven by a script.
5. **Actions and finding one's way**, U51 to U63: the app again, on a phone and with a mouse.
6. **Phones and other browsers**, U64 to U73: the code, [`old-browsers.ts`](#the-scripts), and MDN.

Measure before you judge, and keep the two apart in the report: first what was printed or seen, then what a person makes of it. What a tool prints is a place to look at, not a finding.

When the scope is what changed, go on the tour with only the states that the change can touch, and take every item of the parts that those states and the changed texts belong to.

## The scripts

Run these from the worktree's root. Each prints what it finds and judges nothing. The project's file says what to give them.

- **Texts**: `node <skills>/audit-usability/scripts/texts.ts <folder>…` lists every Japanese text in the code of these folders with its place. For an app in another language, list them yourself. What the browser itself says, such as in its file picker, isn't in it.
- **The tour**: `node <skills>/audit-usability/scripts/tour.ts <port> <your folder>/tour` opens every state of the app on a phone (320 and 390px) and with a mouse (768 and 1440px), takes pictures, and measures each with the functions of [`look.ts`](#what-the-tour-gives). It deletes the checkout's local data ([Bounds](../audit/common.md#bounds)), and builds and starts the app, by what `.agents/project/audit-usability/tour.ts` says. Where the project has no such file, `--help` gives its form: write it in your worktree, with the states that the code shows, and hand it over with the report. Go by hand to a state that the script couldn't reach: the way may have changed.
- **Older browsers**: `node <skills>/audit-usability/scripts/old-browsers.ts <your folder>/compat` compares the build with [MDN's compatibility data](https://github.com/mdn/browser-compat-data). It needs the network, a [build of the app](../audit/running-the-app.md#build-it), and [what the project sets](../working-rules/SKILL.md#what-a-project-sets): `servedFiles`, `codeFolders` and `oldestBrowsers`. Where no document has the promise in such lines, name a file of your own that has, in `oldestBrowsers`, and undo that at the end. It reads CSS with the project's package `svelte` and JavaScript with `typescript`. Without `svelte`, it says that it left out the CSS: look up the features of the CSS in the data that it has fetched, `<your folder>/compat/package/data.json`. Without `typescript`, it stops before it fetches the data.

### What the tour gives

The pictures of a phone are at 320 and 390px, in the light theme and in the dark one; the wide ones are at 768 and 1440px, in the light theme. They show the top of the page, or the place that the state is about.

Look at every picture of a phone. Where the page's viewport tag has no `initial-scale`, Chromium makes a page that is wider than the screen smaller to fit, so that its picture looks almost right: go by the printed line `The page is …px wider than the screen`. Of the wide ones, look at those that show what a phone doesn't, and at another only when the tour printed something at 768 or 1440px that the phone doesn't have.

These, in [`look.ts`](scripts/look.ts), are each given a tab. Note the states and widths where each thing was found, which the tour prints in full:

- **Targets under 44px** (`smallTargets`): the area that takes the press, found by trying the points around the middle of each control, so an area wider than the drawing counts. Where something around the control takes the press for it, such as a card around its text, the printed size is too small. Links with the class `link` within a sentence are left out.
- **Text under something else** (`coveredText`): text that is still covered after scrolling it to the middle of the screen, and what covers it.
- **Text cut off** (`cutText`): text beyond the edge of what holds it, with … or without a mark, and fields too small for what they hold. It doesn't see a fade: look at the picture. Text that the app folds on purpose is listed as well.
- **Neighbors out of line** (`nearlyAligned`): two parts beside or below each other in one flex box or grid whose edges and middles all miss by up to 4px (one step of Tailwind's spacing; more is taken for a space left on purpose). Most of these can't be seen; look before you report one. It compares the boxes, not the text or icon drawn in them, and nothing that is placed in another way or lies in two such boxes: look at the pictures.

Take screenshots at other sizes and in other states with a script of your own, as [running-the-app.md](../audit/running-the-app.md#drive-it-with-a-script) describes. Give `newDevice` the option `bypassCSP: true` to change styles with `addStyleTag`: an app's policy may refuse them otherwise.

### Measuring by hand

[`shifts.ts`](scripts/shifts.ts) watches what moves, and [`compare-pictures.ts`](scripts/compare-pictures.ts) compares what is seen:

- `watchShifts(tab)` starts watching, and returns a function: each call gives what has changed its place since the last one, from where to where (x, y, width, height), and whether that was within half a second after a press or a key. Scrolling, and what is moved by `transform`, don't count.
- `lookChange(target, act)` compares pictures of the target and the 6px around it before and after `act`: how many of the pixels changed, and two contrasts between before and after: the one that half of the changed pixels reach, and that of the one that changed most. An icon that moves by half a pixel makes the second high: for the change of a surface, go by the first. When only a small share of the pixels changed, the surface stayed as it was, and both speak of the icon. "Nothing changed" settles an item; a small change needs your eyes.
- `contrastBetween(tab, a, b)` gives the contrast between the colors at two points of the screen, such as a picture and what is around it (U29), or a button that can't be used and one that can (U31).

### Judging the list

`old-browsers.ts` leaves out what `@supports` asks about, and what stands beside its prefixed form. For the rest, ask what is left in that browser. "Partly" stands for a version that has it with parts missing or wrong, with MDN's note on which:

- **A selector it doesn't know** takes the whole rule with it. Look at what the rule does, and whether another one gives the same without it.
- **A property or a value** is dropped alone: the one before it holds, or the default.
- **JavaScript** stops at a missing function unless the code asks first (`?.`, `in`, `typeof`, `try`). Read the place in the app's code. For one that is "only in packages", search the build for it and see whether the app gets there: most are names of a package's own, as are the ones in the line "Names that the app gives to things of its own as well", unless a browser's object stands before the dot.
- **HTML attributes** are ignored.

Harm is a control that can't be seen, reached or used, or a text that can't be read. A missing animation, softer line breaks or a plain scrollbar are none.

The script goes by names, in the built CSS and JavaScript: look up by hand what the HTML files use, and the syntax of the JavaScript. It can't see a feature that shares its name with an older one, an option built elsewhere than in the call, regular expressions, a different behavior under the same name, or bugs of an old version. When it lists properties that the data doesn't know, or the build uses something newer than the date beside `DATA_VERSION` in the script, name a newer version with `--data`.

Without the network, say so in the line for U70, and go through the CSS that the project wrote (with Tailwind, also what it makes of the less common classes) with what you know, marked as unproven.

### Under each heading

What has to hold stands in the criteria. "The pictures" are those of the tour, and "the tour" is what it measured.

- **Words**: go through the list of texts, once for each item.
  - For U2, write down each noun and verb for what the app holds and does, with the texts that use it. For U4, find in the code every cause that leads to each message. For U6, cover each sentence in turn. For U8, press each button, and compare.
- **Sizes and places**: the tour measures U15, U18, U19, U20 and U22; the pictures show whether what it printed is seen. For U19, also make two names that begin alike, and for U20 a long word without a place to break, unless the project's tour has them. For U21, measure the gap on both sides wherever a picture leaves a doubt. For U25, write 40 lines, committing a [conversion](../audit/running-the-app.md#typing-through-an-ime) in each, in the field for a new entry and in the last entry.
- **Looks and states**:
  - For U30, use `lookChange` with the mouse held down on each kind of control, and with the mouse over it. Hold the mouse down on a phone too: a touch that a script holds down doesn't set `:active`, so nothing would seem to change. Move the mouse off the control before you let go, or it counts as a click. Drag slowly what can be dragged or swiped, with the mouse and with touch, and take a picture halfway. For U32, list each element that reacts to a press, then what looks as if it did and doesn't.
  - For U33, compare the computed styles. For U34, go through each use. For U35, search the app's code for colors written out. For U37, take screenshots during a slowed load.
- **Waiting, and what comes by itself**: use `holdAnswers`, `slowDown` and a large photo to make each wait last. For U43 and U44, `watchShifts` names what moved by itself.
- **Nothing there, and failures**: for U46, use `failReads`. For U47, cause each failure from each of those places.
- **What an action does**: list what a person can do, try each on a phone and with a mouse, and write in one line what is seen half a second later. For U53, write ten entries, edit, sort and delete some, and restore one: no question comes. For U57, fill in a table of the fields against the ways to leave them.
- **Finding one's way**: for U59, name each thing that one place has and its likeness lacks.
- **Fingers and keyboards of phones**: `app.PHONE` stands for a phone, as far as Chromium shows it; what depends on a real one goes under "For a person".
  - For U65, read those attributes of every field, and compare with what Enter does there. For U66, read how each fixed part is placed, and what the browser does to it then. For U67, read each `touch-action`, `preventDefault`, `user-select` and `overscroll-behavior`, and say what still works on that element.
- **Other browsers**: for U70, go through what `old-browsers.ts` prints, as [Judging the list](#judging-the-list) says, and note for each entry what a person sees there instead. For U71, name the styles, and look in MDN for what Safari and Firefox do with each `appearance`, `-webkit-…`, `::-webkit-…`, `scrollbar-…` and `color-scheme` in the build. For U72, look also at where `innerHeight` is read once and kept. For U73, change the `font-family` with `addStyleTag`, on a device with `bypassCSP: true`.

## For a person

Chromium with touch turned on is no phone, and neither Safari nor Firefox. List these under "For a person", without those that the scope doesn't touch or the app has nothing for, and add what you met. They need an iPhone (Safari, and installed on the home screen), an Android phone (Chrome), and Safari and Firefox on a computer:

1. **Hold it in one hand** (U15, U17): write, attach a photo, delete an entry and undo it with the thumb. Nothing else is pressed by mistake.
2. **The keyboard** (U25, U64 to U66): write an entry and edit an old one. The keyboard comes only then, and the line and the buttons that add and finish it can be reached above it.
3. **Gestures** (U67, U68): swipe from the edge, pull down, select a word by pressing long, zoom in with two fingers, on an entry, in the menu and in the viewer. The phone does what it does elsewhere.
4. **Edges** (U69, U37): the installed app, upright and sideways, in both themes. Nothing lies under the notch or the bar at the bottom, and the bars have the color of the page.
5. **Bright and dark** (U29 to U31): outside in the sun, and at night at the lowest brightness. Frames, gray text and the chosen entry can still be seen.
6. **Other browsers** (U71 to U73): every screen in Safari and in Firefox, beside the pictures of the tour. Name what looks different and hinders.
7. **Someone new** (U5, U36, U45, U58): give the app to a person who has never seen it, and ask them to write an entry, put one in a new group, delete one and get it back. Say nothing, and note where they stop.

## The references

- The UI document comes first.
- Apple's [Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/) say how texts, sizes, looks, waits and questions should be. They were chosen because their rules are concrete and kept up, by the maker of one of the two systems that nearly all phones run.
- [Nielsen's heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/) cover what an action tells and finding one's way, much of which Apple leaves to its system. They were chosen because they hold for any system and were drawn from 249 problems that had been found. Where both speak of the same thing, Apple's guidelines hold, since they are more concrete, except where [left-out.md](left-out.md) says otherwise.
- [Nielsen's limits of 1 and 10 seconds](https://www.nngroup.com/articles/response-times-3-important-limits/) and [Google's advice on touch targets](https://support.google.com/accessibility/android/answer/7101858) are there for their numbers: how long a wait may stay without a sign or a way on, and the space between targets. Nielsen's rest on what people notice and how long they stay attentive, and Google makes Android, the other system that nearly all phones run.
- [left-out.md](left-out.md) says what was left out of these and why. A second user, a help page, sharing entries or a native app would change that.
