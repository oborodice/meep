# Usability

The numbers are the criteria's own. Each group names what it comes from: [UI.md](../../docs/UI.md) first, then Apple's [Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/) (HIG) and [Material Design](https://m3.material.io/) for sizes, times and wording, then [Nielsen's heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/) (N1 to N10 there, written out here) for what these leave open.

"The pictures" are those that [`tour.ts`](../skills/audit-usability/SKILL.md#the-scripts) saves, "the tour" is what it prints, and "every screen" means each of its states at its four widths. An item is settled by what it says is right, not by whether another way would be nicer.

## Words

From [Text](../../docs/UI.md#text) and HIG's [Writing](https://developer.apple.com/design/human-interface-guidelines/writing). Go through the list that [`texts.ts`](../skills/audit-usability/SKILL.md#the-scripts) prints, once for each item. Whether a text is true belongs to `audit-bugs` and `audit-sync`; here it is about what someone makes of it.

- **U1**: Each text ends with 「。」 or without it, as UI.md says.
- **U2**: One thing has one word, and one word means one thing. Write down each noun and verb for what the app holds and does, with the texts that use it. Right: the established words of UI.md where it has one, the same verb on a button, in its question and in the notice of its result, and no word that stands for two things.
- **U3**: A notice makes sense to someone who looked away while it came: it names what happened, and to what when more than one thing on the screen could be meant.
- **U4**: A failure says what wasn't done, and then what to do, or that the app goes on trying. For each message, find in the code every cause that leads to it: what it advises can be done from there, and helps with each of them or says when it doesn't.
- **U5**: No word needs knowledge of how the app is made. For each word that isn't in everyday use or in a phone's own settings, say what someone who has never made software would take it for: it is wrong when they would then do something else, or nothing.
- **U6**: Nothing is said that changes nothing. Cover each sentence of a notice, a question and an empty screen in turn: when no one would act or expect anything differently without it, it goes.
- **U7**: Every question before an action names what it is about, how much is lost, and whether that can be undone. The button that goes on carries the verb of the action, not 「OK」 or 「はい」, and the other is 「キャンセル」.
- **U8**: A label says what pressing does, not what is there now. Press each button, and compare. For one that switches between two states, both labels follow this.
- **U9**: Sentences are all in the same polite form (です・ます), and labels of one kind have one form: verb, noun, or noun with する.
- **U10**: Numbers, dates and units look the same everywhere: 件 for memos, 枚 for images, half-width digits, one form of date. Look at 0, 1 and more than 1000 (with a comma or without) where a number is put in.
- **U11**: What a text says about a place (「上の」「ここ」) or a control (its name) holds in every screen where it can appear, at each width.
- **U12**: A text fits the device it is on: nothing on a touch screen speaks of a key or a click, nothing with a mouse of tapping. `(pointer: fine)` decides which one it is.
- **U13**: A text with a name put into it can still be read with a name of 50 characters (the limit of a category), one with 「」 or a line of spaces in it, and one that is itself a word of the app: one sees where the name ends.
- **U14**: What leaves the app has a name that tells what it is where it lands: a saved image in a folder with many, a tab among twenty, the app on the home screen, the shared file.

## Sizes and places

From [Look](../../docs/UI.md#look) and [Interaction and accessibility](../../docs/UI.md#interaction-and-accessibility), HIG's [Layout](https://developer.apple.com/design/human-interface-guidelines/layout) and [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility), and Material's [Structure](https://m3.material.io/foundations/designing/structure). The tour measures U15, U18, U19, U20 and U22; the pictures show whether what it printed is seen.

- **U15**: On a touch screen, everything that takes a tap takes it on at least 44 × 44px, with the exceptions that UI.md names.
- **U16**: On each exception, tapping what lies beside or under the small target still works: the part of the thumbnail that opens the image is at least 24 × 24px (WCAG 2.5.8) in one piece, at 320px too.
- **U17**: A button that removes something at once doesn't touch one that is pressed often: the areas that take the press are at least 8px apart (Material's space between targets), or the removal can be undone where one stands.
- **U18**: Nothing covers text or a control that is in use. What lies over the page on purpose (a notice, a menu, a bubble, a badge) leaves free the line that is being written, and what it belongs to. The end of each list can be scrolled clear of the highest notice.
- **U19**: Text that is cut off shows that there is more (… or a fade), and the whole can be read at that place, by touch as well: a tooltip alone doesn't count on a phone. Names that begin alike can be told apart.
- **U20**: No screen scrolls sideways, with a URL, a word or a name that has no place to break in every place that shows one.
- **U21**: What belongs together is closer than what doesn't: a label to its field, a message to what it is about, a button to what it acts on. Measure the gap on both sides wherever a picture leaves a doubt.
- **U22**: What stands in one row or column shares an edge or its middle. A difference of 1px or more counts between edges that are drawn (frames, icons, lines of text), unless a comment gives a reason.
- **U23**: The same distance stands for the same thing: the space around the column, between cards and inside them is that of `--spacing-gutter` and `--spacing-card` for the composer, a card, a card in the trash, and what stands in their place (a notice, an empty screen, a loading one).
- **U24**: No line of text is longer than the column (`--container-column`), and in a window of 2560px (a wide monitor) nothing that belongs to a memo stands outside it.
- **U25**: At 320 × 568 (the smallest screen of the tour), the last line of a text being written and the button that ends writing fit on the screen together, above the highest notice. Write 40 lines, committing a [conversion](../skills/audit/running-the-app.md#typing-through-an-ime) in each, in the composer with nothing else on the screen and in the last card of a list: with little below the field, the page can jump.
- **U26**: On both sides of the change at 768px (767 and 768), nothing overlaps, and no name is cut shorter than at 390px.
- **U27**: No text is smaller than 11px (the least that HIG's [Typography](https://developer.apple.com/design/human-interface-guidelines/typography) names for a phone), and none that has to be read to go on is smaller than 12px (Material's smallest running text). Text fields have at least 16px: Safari on an iPhone zooms into smaller ones and stays there.
- **U28**: The order fits the importance: what one came for (writing, the newest memos) is in view without scrolling on each phone size, and nothing that is rarely needed stands before it.

## Looks and states

From [Look](../../docs/UI.md#look), HIG's [Dark Mode](https://developer.apple.com/design/human-interface-guidelines/dark-mode) and Material's [states](https://m3.material.io/foundations/interaction/states/overview). Contrast itself belongs to `audit-accessibility` (1.4.3, 1.4.11).

- **U29**: Whatever a light picture shows, the dark one shows too, and the reverse: edges, shadows, icons, frames, the end of a card. Look at images of several colors as well, as thumbnails and enlarged: each can be told from what is around it, and its buttons are seen on it.
- **U30**: Pressing shows. For each kind of control, `lookChange` with the mouse held down on it sees a change before it is let go, and on a device with a mouse, also with the mouse over it. On a touch screen nothing stays behind after the tap.
- **U31**: What can't be used now looks different from what can, in the same way everywhere, and still legible. What makes it usable again is seen on the same screen, or follows from the screen by itself, such as a send button beside an empty field.
- **U32**: What can be pressed looks it, and nothing else does. List each element that reacts to a press: it has a frame, an underline, an icon or a row of a menu. Then list what has such a look and doesn't react.
- **U33**: Compare the computed frame, corners, shadow, padding, text size and color within each group that UI.md's first rule under "Look" names, across all screens. Icons have the size that UI.md gives them, and muted parts have its shade.
- **U34**: Go through each use of `text-error` and `btn-error`, and each message without it, and hold it against UI.md's rule for red.
- **U35**: Search `src/` for colors written out (`#`, `rgb`, `oklch`, `black`, `white`, a Tailwind color with a number) instead of the theme's. Each has a comment that says why, or lies on what has the same color in both themes, such as a photo. Of the theme's colors, borders use those that UI.md names, and no new color does what an existing one could.
- **U36**: An icon without a word means here what it means in the apps that come with a phone (SF Symbols, Material Symbols). For one that has no such meaning, or another, a word stands beside it, or it is met only where its meaning shows by itself. A notice's button that does something is a word, as UI.md says.
- **U37**: The theme is there from the first picture: with 「ダーク」 chosen on a light device, and the reverse, no other background flashes on opening or reloading. Take screenshots during a slowed load. The color of the bars (`theme-color`) follows the choice as well.
- **U38**: From one picture alone, a person can tell which screen it is, which memo they are in, what is chosen, and whether anything is not yet sent.

## Waiting

From HIG's [Loading](https://developer.apple.com/design/human-interface-guidelines/loading), and the [limits of 0.1, 1 and 10 seconds](https://www.nngroup.com/articles/response-times-3-important-limits/). Use `holdAnswers`, `slowDown` and a large photo to make each wait last.

- **U39**: What the device can do by itself doesn't wait for the server: adding, editing, deleting, undoing, restoring and categories show their result while every answer is held back.
- **U40**: A wait of more than a second shows that it goes on, where one pressed or where the result will be. List each wait: signing in, signing out, syncing, updating, making an image smaller, loading a thumbnail and a large image, saving an image, the first memos on a new device.
- **U41**: In a wait of more than ten seconds, one can go on with something else or leave it, and sees that it hasn't stopped. While signing out, only the last holds.
- **U42**: Nothing looks finished or empty before it is known. Look at each list, count and image before its first answer has come: on a new device, on another screen, and after a reload with thousands of memos.
- **U43**: What comes late has its place kept: nothing moves when an image, a name or the rest of a list arrives. `watchShifts` names what moved by itself.
- **U44**: Let what comes and goes by itself (notices, marks, what another device sends) do so while someone reads, writes or is about to press: `watchShifts`, with the page at its top, scrolled a little so that the composer is still in view, and scrolled far. UI.md says what may move.

## Nothing there, and failures

From UI.md, HIG's [Writing](https://developer.apple.com/design/human-interface-guidelines/writing) and [Feedback](https://developer.apple.com/design/human-interface-guidelines/feedback), and N9. Whether anything is lost belongs to `audit-sync`.

- **U45**: Each empty screen says what would be here, and how it gets there when the person does that; what it names is on the same screen, and works.
- **U46**: Nothing there, not read yet and could not be read look different from each other: memos, the trash, a category, an image, each after `failReads`, offline, and with a failing server.
- **U47**: A message is seen when it comes: beside what it is about, or at a place that is in view wherever one has scrolled to. Cause each failure from the top, from the middle of a long list, and with a menu, a dialog or the viewer open.
- **U48**: A message that asks for something stays until that is done or refused. One that goes by itself can be missed without harm: what it said can be seen some other way afterwards, or doesn't matter then. Where missing it does harm, it stays for four seconds (Material's least), or for a second per four characters (the pace of Japanese subtitles) when that is longer. A shorter time alone is no finding.
- **U49**: Two things to say at once: go through the pairs of notices that can meet (out of date, not read, not saved, waiting long for another tab, unsent, offline, the result of a sync, the typed-in memo that went, undo, an image that failed). The one that asks for something is seen, no other hides it, and what was put aside comes back while it still holds.
- **U50**: After a failure, the way to go on is there: the same button can be pressed again, or another is named, and what was typed or chosen is still in place.

## What an action does

From N1, N3 and N5, HIG's [Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts) and [Undo and redo](https://developer.apple.com/design/human-interface-guidelines/undo-and-redo). List what a person can do: add, edit, finish, delete, undo, restore, delete for good, attach, remove and save an image, add, rename and delete a category, change the theme, sync, update, sign out. Try each on a phone and with a mouse, and write in one line what is seen half a second later.

- **U51**: Each action shows that it was done, in view, without scrolling: the thing itself changes, or a notice says so.
- **U52**: Each change can be taken back, or asks first; never neither. The way back is named or shown at the moment one would want it.
- **U53**: What can be taken back doesn't ask. Write ten memos, edit, sort and delete some, and restore one: no question comes.
- **U54**: In a question, the button that destroys looks like one, the other one is what Enter or a hasty tap meets first, and both stand in the same order in every question.
- **U55**: Everything that opens shows how to close it: the menu, the settings, a question, the viewer, a name being typed, a memo being edited. On a phone, that is a button or the free space around it, and not only Esc or a gesture.
- **U56**: One sees where a thing went: a memo after adding, restoring or deleting its category, an image after attaching, a category after adding or renaming.
- **U57**: Leaving something half done has the outcome one expects, and the same everywhere. Fill in a table of the composer, a card, a new category, a renamed one and the passphrase against Enter, Ctrl or ⌘ + Enter, Esc, pressing beside it, another screen and going back: kept, given up or done. Two rows that differ have a reason that a person can see.

## Finding one's way

From N4, N6, N7 and N8.

- **U58**: Everything that the app can do is found by looking: for each action that a key or hovering starts, a control in view does it too, at the place where one would want it. On a touch screen, nothing waits for a mouse to hover.
- **U59**: What works in one place works in its likeness: composer and card, card and trash, a thumbnail and the viewer, the menu of a phone and that of a wide window. Name each thing that one has and the other lacks; it is wrong when someone would try it there and nothing says no.
- **U60**: With 200 memos, 30 categories (more than any of the screens shows) and names of 50 characters, the current screen is marked in the menu, in view when the menu opens, and the last entry can be reached.
- **U61**: Coming back finds things as they were: after the viewer, a question, another screen, back and forward, and a reload, one is at the place in the list where one was, or at its top for a reason that shows.
- **U62**: A memo that is folded shows enough to know it by and that it goes on; unfolding and folding keep its beginning in view, and nothing folds while it is read or written.
- **U63**: An installed app has no address bar: with `display: standalone`, every screen has a way back, a link from a memo leaves the app open behind it, and what a reload would repair is offered by the app.

## Fingers and keyboards of phones

From [Interaction and accessibility](../../docs/UI.md#interaction-and-accessibility) and HIG's [Text fields](https://developer.apple.com/design/human-interface-guidelines/text-fields). `app.PHONE` stands for a phone, as far as Chromium shows it; what depends on a real one goes under "For a person".

- **U64**: After each action on a phone, a text field has the focus if UI.md's rule on `mayFocusTextField` gives it, and only then.
- **U65**: Each field brings the keyboard that fits it, and its Enter key says what it does: read `type`, `inputmode`, `enterkeyhint`, `autocapitalize` and `autocomplete` of every field, and compare with what Enter does there.
- **U66**: With a keyboard over the lower half of the screen, the notices and the buttons that belong to writing are not behind it for good: read how each fixed part is placed, and what the browser does to it then.
- **U67**: A gesture of the app doesn't take away one of the phone: scrolling, zooming with two fingers, selecting text by pressing long, pulling down, and swiping back from the edge. Read each `touch-action`, `preventDefault`, `user-select` and `overscroll-behavior`, and say what still works on that element.
- **U68**: Scrolling stays in what is in front: with the menu, a question, the settings or the viewer open, the page behind doesn't move, also at the end of what scrolls.
- **U69**: Nothing lies under the notch, the rounded corners or the bar at the bottom of an installed app, upright and sideways: either `viewport-fit` leaves those to the browser, or `env(safe-area-inset-…)` keeps them free.

## Other browsers

From [Requirements](../../docs/INSTALL.md#requirements). The tests and the audits run in Chromium only. How events differ is B64 of `audit-bugs`; here it is about what is seen.

- **U70**: Nothing needed is missing in the oldest browsers. Go through what [`old-browsers.ts`](../skills/audit-usability/SKILL.md#the-scripts) prints, as [Judging the list](../skills/audit-usability/SKILL.md#judging-the-list) says, and note for each entry what a person sees there instead.
- **U71**: What browsers draw differently is drawn by the app, or fine either way: the fields, the select and its list, the file picker, `dialog` and popovers, scrollbars, the focus ring, the gray flash of a tap. For each of these that the app uses, name the styles that settle it, and look in MDN for what Safari and Firefox do with each `appearance`, `-webkit-…`, `::-webkit-…`, `scrollbar-…` and `color-scheme` in the build.
- **U72**: Heights that mean "the screen" follow the bars of a phone's browser: search for `vh`, `h-screen`, `100%` on the page and `innerHeight`; nothing needed is hidden while the bars show.
- **U73**: No text depends on one font: with a Japanese font that is higher or wider (`font-family` changed by `addStyleTag`, on a device with `bypassCSP: true`), nothing is cut, doubled or shifted off its underline.
