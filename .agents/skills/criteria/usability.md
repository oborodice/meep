# Usability

Each group names what it comes from: Apple's [Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/) (HIG) for wording, sizes, looks, waiting and questions, and [Nielsen's heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/) (N1 to N10 there, written out here) for what an action does and for finding one's way. The project's own document on the UI comes before both. A number is the criteria's own unless its item or the line under the heading names the source of that number.

"Every screen" means each of its states, from a small phone (320px) to a wide window. An item is settled by what it says is right, not by whether another way would be nicer.

## Words

From HIG's [Writing](https://developer.apple.com/design/human-interface-guidelines/writing). Whether a text is true belongs to `audit-bugs`; here it is about what someone makes of it.

- **U1**: Texts of one kind, such as sentences or labels, all end with a full stop, or all without one.
- **U2**: One thing has one word, and one word means one thing: the same verb on a button, in its question and in the notice of its result, and no word that stands for two things.
- **U3**: A notice makes sense to someone who looked away while it came: it names what happened, and to what when more than one thing on the screen could be meant.
- **U4**: A failure says what wasn't done, and then what to do, or that the app goes on trying. What it advises can be done from there, and helps with every cause that leads to the message, or says when it doesn't.
- **U5**: No word needs knowledge of how the app is made. For each word that isn't in everyday use or in a phone's own settings, say what someone who has never made software would take it for: it is wrong when they would then do something else, or nothing.
- **U6**: Nothing is said that changes nothing. When no one would act or expect anything differently without a sentence of a notice, a question or an empty screen, it goes. That is so for what happens inside (an image was made smaller) and for obvious advice.
- **U7**: Every question before an action names what it is about, how much is lost, and whether that can be undone. The button that goes on carries the verb of the action, not "OK" or "Yes", and the other one is "Cancel".
- **U8**: A label says what pressing does, not what is there now. For one that switches between two states, both labels follow this.
- **U9**: Sentences all address the person in the same form, polite or familiar, and labels of one kind have one form, such as a verb or a noun.
- **U10**: Numbers, dates and units look the same everywhere: one unit for each kind of thing, one form of digits, one form of date. Look at 0, 1 and more than 1000 (with a comma or without) where a number is put in.
- **U11**: What a text says about a place ("above", "here") or a control (its name) holds in every screen where it can appear, at each width.
- **U12**: A text fits the device it is on: nothing on a touch screen speaks of a key or a click, nothing with a mouse of tapping.
- **U13**: A text with a name put into it can still be read with a name as long as the limit allows, one with quotation marks or a line of spaces in it, and one that is itself a word of the app: one sees where the name ends.
- **U14**: What leaves the app has a name that tells what it is where it lands: a saved image in a folder with many, a tab among twenty, the app on the home screen, the shared file.

## Sizes and places

From HIG's [Layout](https://developer.apple.com/design/human-interface-guidelines/layout), [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility) and [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons), which gives the 44px.

- **U15**: On a touch screen, everything that takes a tap takes it on at least 44 × 44px, with the exceptions that the project has decided on.
- **U16**: On each exception, tapping what lies beside or under the small target still works: what is left there for the tap is at least 24 × 24px (WCAG 2.5.8) in one piece, at 320px too.
- **U17**: A button that removes something at once doesn't touch one that is pressed often: the areas that take the press are at least 8px apart ([Google's advice for Android](https://support.google.com/accessibility/android/answer/7101858)), or the removal can be undone where one stands.
- **U18**: Nothing covers text or a control that is in use. What lies over the page on purpose (a notice, a menu, a bubble, a badge) leaves free the line that is being written, and what it belongs to. The end of each list can be scrolled clear of the highest notice.
- **U19**: Text that is cut off shows that there is more (… or a fade), and the whole can be read at that place, by touch as well: a tooltip alone doesn't count on a phone. Names that begin alike can be told apart.
- **U20**: No screen scrolls sideways: text without a place to break stays inside the window, in every place that shows a URL, a word or a name.
- **U21**: What belongs together is closer than what doesn't: a label to its field, a message to what it is about, a button to what it acts on.
- **U22**: What stands in one row or column shares an edge or its middle. A difference of 1px or more counts between edges that are drawn (frames, icons, lines of text), unless a comment gives a reason.
- **U23**: The same distance stands for the same thing: the space around the column, between cards and inside them is the same for every kind of card, and for what stands in its place (a notice, an empty screen, a loading one).
- **U24**: No line of text is longer than the column that the project has set for it, and in a window of 2560px (a wide monitor) nothing that belongs to an entry stands outside it.
- **U25**: At 320 × 568 (the smallest phone), the last line of a text being written and the button that ends writing fit on the screen together, above the highest notice. This holds for a new entry with nothing else on the screen and for the last one of a list: with little below the field, the page can jump.
- **U26**: On both sides of each width at which the layout changes, nothing overlaps, and no name is cut shorter than at 390px.
- **U27**: No text is smaller than 11px (the least that HIG's [Typography](https://developer.apple.com/design/human-interface-guidelines/typography) names for a phone), and none that has to be read to go on is smaller than 12px.
  - (browsers): Text fields have at least 16px: Safari on an iPhone zooms into smaller ones and stays there.
- **U28**: The order fits the importance: what one came for is in view without scrolling on each phone size, and nothing that is rarely needed stands before it.

## Looks and states

From HIG's [Dark Mode](https://developer.apple.com/design/human-interface-guidelines/dark-mode), [Color](https://developer.apple.com/design/human-interface-guidelines/color), [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons), [Icons](https://developer.apple.com/design/human-interface-guidelines/icons), [Launching](https://developer.apple.com/design/human-interface-guidelines/launching) and [Gestures](https://developer.apple.com/design/human-interface-guidelines/gestures). Contrast itself belongs to `audit-accessibility` (1.4.3, 1.4.11).

- **U29**: Whatever a light picture shows, the dark one shows too, and the reverse: edges, shadows, icons, frames, the end of a card. Look at images of several colors as well, as thumbnails and enlarged: each can be told from what is around it, and its buttons are seen on it.
- **U30**: Pressing shows. Each kind of control changes its look before it is let go, and on a device with a mouse, also with the mouse over it. On a touch screen nothing stays behind after the tap. What is dragged or swiped follows the finger or the mouse, and shows before it is let go what that will do.
- **U31**: What can't be used now looks different from what can, in the same way everywhere, and still legible. What makes it usable again is seen on the same screen, or follows from the screen by itself, such as a send button beside an empty field.
- **U32**: What can be pressed looks it, and nothing else does. What reacts to a press has a frame, an underline, an icon or a row of a menu.
- **U33**: Parts that do the same job, such as all menus, all dialogs or all text buttons, have the same frame, corners, shadow, padding, text size and color across all screens. Icons in the same kind of place have one size, and muted parts have one shade.
- **U74**: The sizes and spaces of a part suit what its content is for, not only its neighbors. A problem of one part isn't taken over into another that is made like it: it is fixed in both, or has an issue when that fix is large.
- **U34**: Red follows one rule everywhere, such as "only when the person has to do something": each use of it keeps the rule, and so does each message without it.
- **U35**: Colors are the theme's, not written out, with the exceptions that the project has decided on, and no new color does what an existing one could.
  - (CSS): Look in the app's code for `#`, `rgb`, `oklch`, `black` and `white`.
- **U36**: An icon without a word means here what it means in the apps that come with a phone (SF Symbols, Material Symbols). For one that has no such meaning, or another, a word stands beside it, or it is met only where its meaning shows by itself.
- **U37**: The theme is there from the first picture: with the dark theme chosen on a light device, and the reverse, no other background flashes on opening or reloading. The color of the bars follows the choice as well.
  - (HTML): The color of the bars is `theme-color`.
- **U38**: From one picture alone, a person can tell which screen it is, which entry they are in, what is chosen, and whether anything is not yet sent.

## Waiting, and what comes by itself

From HIG's [Loading](https://developer.apple.com/design/human-interface-guidelines/loading) and [Progress indicators](https://developer.apple.com/design/human-interface-guidelines/progress-indicators), and Nielsen's [limits of 0.1, 1 and 10 seconds](https://www.nngroup.com/articles/response-times-3-important-limits/).

- **U39**: What the device can do by itself doesn't wait for the server: its result shows without waiting for an answer.
- **U40**: A wait of more than a second shows that it goes on, where one pressed or where the result will be.
- **U41**: In a wait of more than ten seconds, one can go on with something else or leave it, and sees that it hasn't stopped.
- **U42**: Nothing looks finished or empty before it is known. This holds for each list, count and image before its first answer has come: on a new device, on another screen, and after a reload with thousands of entries.
- **U43**: What comes late has its place kept: nothing moves when an image, a name or the rest of a list arrives.
- **U44**: Content shifts only as the immediate result of what the person just did there. What comes and goes by itself (notices, marks, what another device sends) moves nothing while someone reads, writes or is about to press: with the page at its top, scrolled a little, and scrolled far.

## Nothing there, and failures

From HIG's [Writing](https://developer.apple.com/design/human-interface-guidelines/writing), [Feedback](https://developer.apple.com/design/human-interface-guidelines/feedback) and [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility), and N9.

- **U45**: Each empty screen says what would be here, and how it gets there when the person does that; what it names is on the same screen, and works.
- **U46**: Nothing there, not read yet and could not be read look different from each other: each list and each image, when reading fails, offline and with a failing server.
- **U47**: A message is seen when it comes: beside what it is about, or at a place that is in view wherever one has scrolled to. This holds from the top, from the middle of a long list, and with a menu, a dialog or the viewer open.
- **U48**: A message that asks for something stays until that is done or refused. One that goes by itself can be missed without harm: what it said can be seen some other way afterwards, or doesn't matter then. For such a one, a short time alone is no finding. Where missing it still costs something, such as the button that it brings, it stays for at least four seconds, or for as long as it takes to read when that is longer.
- **U49**: Two things to say at once: go through the pairs of notices that can meet. The one that asks for something is seen, no other hides it, and what was put aside comes back while it still holds.
- **U50**: After a failure, the way to go on is there: the same button can be pressed again, or another is named, and what was typed or chosen is still in place.

## What an action does

From N1, N3 and N5, and HIG's [Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts), [Undo and redo](https://developer.apple.com/design/human-interface-guidelines/undo-and-redo) and [Modality](https://developer.apple.com/design/human-interface-guidelines/modality). An action is whatever a person can do, from adding an entry to signing out.

- **U51**: Each action shows that it was done, in view, without scrolling: the thing itself changes, or a notice says so.
- **U52**: What a person does to what they keep in the app can be undone or changed back, or the app asks first. The way back is named or shown at the moment one would want it.
- **U53**: No question comes before what can be undone, such as moving an entry to the trash.
- **U54**: In a question, the button that destroys looks like one, the other one is what Enter or a hasty tap meets first, and both stand in the same order in every question.
- **U55**: Everything that opens shows how to close it: the menu, the settings, a question, the viewer, a name being typed, an entry being edited. On a phone, that is a button or the free space around it, and not only Esc or a gesture.
- **U56**: One sees where a thing went: an entry after adding, restoring or deleting its category, an image after attaching, a category after adding or renaming.
- **U57**: Leaving something half done has the outcome one expects, and the same everywhere. For Enter, Ctrl or ⌘ + Enter, Esc, pressing beside it, another screen and going back, it is kept, given up or done alike in every field. Two that differ have a reason that a person can see.

## Finding one's way

From N1, N4, N6 and N8, and HIG's [Launching](https://developer.apple.com/design/human-interface-guidelines/launching) and [Gestures](https://developer.apple.com/design/human-interface-guidelines/gestures).

- **U58**: Everything that the app can do is found by looking: for each action that a key or hovering starts, a control in view does it too, at the place where one would want it. On a touch screen, nothing waits for a mouse to hover.
- **U59**: What works in one place works in its likeness: a new entry and an old one, a thumbnail and the viewer, the menu of a phone and that of a wide window. A thing that one has and the other lacks is wrong when someone would try it there and nothing says no.
- **U60**: With many entries, more lines in the menu than any of the screens shows, and names as long as the limit allows, the current screen is marked in the menu, in view when the menu opens, and the last line of the menu can be reached.
- **U61**: Coming back finds things as they were: after the viewer, a question, another screen, back and forward, and a reload, one is at the place in the list where one was, or at its top for a reason that shows.
- **U62**: An entry that is folded shows enough to know it by and that it goes on; unfolding and folding keep its beginning in view, and nothing folds while it is read or written.
- **U63** (browsers): An installed app has no address bar: with `display: standalone`, every screen has a way back, a link from an entry leaves the app open behind it, and what a reload would repair is offered by the app.

## Fingers and keyboards of phones

From HIG's [Text fields](https://developer.apple.com/design/human-interface-guidelines/text-fields), [Virtual keyboards](https://developer.apple.com/design/human-interface-guidelines/virtual-keyboards) and [Gestures](https://developer.apple.com/design/human-interface-guidelines/gestures).

- **U64**: After each action on a phone, a text field has the focus when the person asked to write there, and otherwise only if a text field already had it, since the keyboard covers half of the screen.
- **U65**: Each field brings the keyboard that fits it, and its Enter key says what it does.
  - (HTML): Look at `type`, `inputmode`, `enterkeyhint`, `autocapitalize` and `autocomplete`.
- **U66**: With a keyboard over the lower half of the screen, the notices and the buttons that belong to writing are not behind it for good.
- **U67**: A gesture of the app doesn't take away one of the phone: scrolling, zooming with two fingers, selecting text by pressing long, pulling down, and swiping back from the edge.
- **U68**: Scrolling stays in what is in front: with the menu, a question, the settings or the viewer open, the page behind doesn't move, also at the end of what scrolls.
- **U69**: Nothing lies under the notch, the rounded corners or the bar at the bottom of an installed app, upright and sideways.
  - (CSS): Either `viewport-fit` leaves those places to the browser, or `env(safe-area-inset-…)` keeps them free.

## Other browsers

How events differ is B64 of `audit-bugs`; here it is about what is seen.

- **U73**: No text depends on one font: with a font that is higher or wider, nothing is cut, doubled or shifted off its underline.
- **U70** (browsers): Nothing needed is missing in the oldest browsers that the app supports.
- **U71** (browsers): What browsers draw differently is settled by a style, or either look does no harm. Look at each of these that the app uses: the fields, the select and its list, the file picker, `dialog` and popovers, scrollbars, the focus ring, the gray flash of a tap.
- **U72** (browsers): Heights that mean "the screen" follow the bars of a phone's browser (not `vh` or `100%` on the page): nothing needed is hidden while the bars show.
