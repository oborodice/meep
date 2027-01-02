# Performance

Seven parts. "Large" means as much data as someone gathers in years of use, "few" a small part of it, and "the limits" are these, on a mid-tier phone:

| What the user waits for                                                                               | Limit                                  | From                    |
| ----------------------------------------------------------------------------------------------------- | -------------------------------------- | ----------------------- |
| The first entries, or the first screen of a first visit (`shown`, `largest paint`)                    | 2.5 s                                  | Core Web Vitals, LCP    |
| The answer to a tap or a letter (`wait`)                                                              | 200 ms                                 | Core Web Vitals, INP    |
| Things that move by themselves (`shift`)                                                              | 0.1                                    | Core Web Vitals, CLS    |
| Anything that stops the page (`longest stop`)                                                         | 200 ms                                 | INP: a tap waits for it |
| What is done once per device or once in months, such as the first sync, and shows that it is going on | 10 s in all, 1 s for one stop          | our own, for large data |
| One request on the server                                                                             | The platform's CPU time per request    | the platform's limits   |
| What all the devices do in a day                                                                      | The platform's daily requests and rows | the platform's limits   |

## Part 1: opening the app

From [Core Web Vitals](https://web.dev/articles/vitals) (LCP and CLS).

- **P1**: First visit, few and large: the first screen shows within the limit. When it needs no data, it doesn't wait for a request to the API or for the device's database to be read.
- **P2**: Opened again, large: the first entries show within the limit. When the device has them, nothing before them waits for the network: they show just as early when each answer takes seconds.
- **P3**: Opened offline, large: what the device has shows as fast as online. Nothing waits for a request to fail.
- **P5**: [audit: needs measuring on large data] From the first entry shown until the page is free, a tap or a letter waits no longer than the limit for an answer.
- **P6**: [audit: needs measuring on large data] How the time to open grows from few to large. Name the step that grows: reading the device's database, making the lists, or drawing. What is drawn at the start doesn't depend on the number of entries.
- **P7**: While the app opens, nothing moves by more than the limit: on a first visit, again and offline, and on a phone's screen with images in the first cards.
- **P8**: Every request before the entries show is needed for that. One that starts only after another ended, though it needs nothing from it, makes the wait longer by a round trip.
- **P9**: What isn't needed to show the first entries (the image viewer, making images smaller, dialogs) doesn't hold up the start: neither its download nor its evaluation lies before the first entry. It may stay only where a measurement on a phone's connection (1.6 Mbit/s) shows that loading it later, together with all else that could wait, gains nothing: the medians of P1 and of P2 change by less than the runs of one version differ.
- **P12**: An update: after a release that changed one component, a device downloads again only the files that hold the change and those that name them.
- **P11** (Service Worker): The Service Worker's own work at the start: its installation begins after the first entries show or doesn't delay them, and opening from the cache reads no file that isn't used.

## Part 2: using it with many entries

From [Core Web Vitals](https://web.dev/articles/vitals) (INP) and [long tasks](https://web.dev/articles/optimize-long-tasks).

- **P21**: [audit: needs measuring on large data] Typing a letter in a new entry, large: within the limit, and as fast as with few.
- **P22**: Typing a letter in a card, short and long, large: the same. What runs for each letter touches that card only: neither the list, the other cards nor the number of entries.
- **P23**: [audit: needs measuring on large data] Typing after many cards were shown: the same. The cards out of sight aren't laid out again for each letter.
- **P24**: [audit: needs measuring on large data] Adding, trashing and bringing back an entry, large: within the limit.
- **P25**: Opening a list again, large: within the limit. Cards that were made before are made anew only where the code gives a reason.
- **P26**: [audit: needs measuring on large data] Scrolling to the next cards: more come before the end of the list is reached at a normal speed, and making them stops the page no longer than the limit.
- **P27**: [audit: needs measuring on large data] Turning the phone or changing the window's width after many cards: the time grows with the cards shown, not with all the entries, and stays within the limit.
- **P28**: [audit: needs measuring on large data] One change that arrives while someone types: within the limit, large, and draws again only the card that changed.
- **P29**: [audit: needs measuring on large data] Many changes that arrive at once, such as after a week offline: the page stops no longer than the limit for the first sync. Where an entry stands in the list can change what it costs.
- **P30**: [audit: needs measuring on large data] Deleting a large group of entries, on the device that does it and on another that receives it: within the limit for something done once. The same later, when the server has deleted those entries for good and a device receives that.
- **P31**: What is computed again from all the entries (filtering, sorting, counting) for one change: list each place, and what it costs large. One that runs for each letter or every few seconds is a finding when it passes the limit.
- **P32**: No work per entry sits inside a loop over all the entries (a search by ID, an insertion that moves the rest), since it grows with the square, unless it costs little even with the large data.
- **P38**: [audit: needs measuring on large data] The longest entry that the app accepts, once in a few long lines and once in as many short ones as fit: typing at its start and its end, opening it, and its links being marked, within the limit.
- **P35** (browsers): No size is read (`scrollHeight`, `getBoundingClientRect`, `getComputedStyle`) after a write in the same task, in a loop over cards: the browser would lay out the page once for each.
- **P36** (browsers): Listeners for `scroll`, `resize`, `pointermove` and `keydown`, and every `ResizeObserver` and `IntersectionObserver`, don't grow with the cards shown, or one event stays within the limit after many cards.
- **P37** (CSS): Animations and transitions change only `transform` and `opacity`, or run on something small, so that scrolling stays smooth while they run.

## Part 3: images

From [images on web.dev](https://web.dev/learn/performance/image-performance).

- **P41**: A card's images load only near the screen. After scrolling past many cards, the requests are those of the cards passed, each image once.
- **P42**: An image that the device already has is never downloaded again: reload, switch screens, and open the viewer twice.
- **P43**: The thumbnail is large enough for the place where it is shown at a phone's pixel density, and no larger than the code's reason for its size says.
- **P45**: Attaching the most images at once, 12 megapixels each: the page answers a tap within the limit while they are made smaller, and says what it is doing.
- **P46**: How many images are made smaller, sent and downloaded at the same time: a limit exists where memory or the connection needs one. A 12-megapixel image takes 48 MB while it is open.
- **P47**: Opening the viewer and going to the next image: the image shows at once when the device has it, and the neighbor is there before the swipe ends, or the code says why not.
- **P48**: Nothing that an image keeps in memory stays after it left the screen.
  - (browsers): Object URLs, bitmaps and canvases are released.

## Part 4: staying open

From how an app is used: a tab that stays open for days on a computer, and a phone that runs on its battery.

- **P51**: Left alone and visible: each request, timer and drawing that repeats has a reason in the code, and the interval that this reason gives. An animation without an end, such as a spinner, exists only while something is really going on.
- **P52**: Hidden: no request, timer or animation goes on, apart from what sends the outbox.
- **P53**: Several tabs of one device: together they ask the server as often as one tab.
- **P54**: Offline, or while the server fails: the attempts become rarer, up to a limit that the code sets, and one success doesn't start all the waiting ones at once.
- **P55**: [audit: needs measuring on large data] Memory after going through every screen a second time is that after the first time. Nodes that still grow by the same number in the last rounds are never given back.
- **P56**: [audit: needs measuring on large data] The same for what is opened and closed: the viewer, dialogs, menus, the undo message, a card added and deleted.
- **P57**: No list or map in the stores only grows (IDs that were seen, failed images, edit histories), or what a tab open for a month holds stays small.
- **P58**: [audit: needs measuring on large data] Memory with the large data open: nothing, such as a copy per screen or the text in an edit history, is held twice without a reason in the code. Say what each entry costs.

## Part 5: the data on the device and on its way

- **P61**: [audit: needs measuring on large data] The first sync, large: the page stops no longer than the limit, the first entries show within it, and the screen says that the rest is on its way.
- **P62**: [audit: needs measuring on large data] The same on a phone's connection (1.6 Mbit/s): it is said that something is on its way, and a connection that is cut doesn't start it all over.
- **P63**: A device receives nothing that it never uses, unless the code gives a reason: fields it drops, entries that were deleted before it signed in, changes that it sent itself.
- **P64**: One edit causes no more than it needs: where it writes to the device's database in several transactions, writes more than the entry and its place in the outbox, or sends more than one request, the code gives a reason.
- **P65**: An edit of an entry with a long text or the most images that it can hold sends what changed. What it sends besides has a reason in the code.
- **P66**: No table on the device is read whole where one row or a count would do, and no transaction stays open longer than it needs.
- **P67**: The outbox with many changes, after a week offline: sending the next one doesn't read them all each time, or that costs less than the request itself. Say how long emptying it takes.
- **P68**: Writing all the received entries, large, happens in as few transactions as the code can keep correct, and typing works meanwhile.
- **P69**: What is told to the other tabs for each change is small (an ID, not the entry), and five tabs open don't each do the work that one could.

## Part 6: the server

Every change to what the server runs: a request, a query, a table, an index or a scheduled job. Whether one run of a job stays within the limits is asked only here (P74).

- **P71**: Each request's rows read, few and large: they grow only where the answer grows. A request that reads rows it doesn't return needs a reason in the code.
- **P72**: The requests that repeat (nothing new to receive): the fewest queries and rows that can answer them. What all the devices send in a day stays within the day's limits.
- **P73**: [audit: needs measuring on large data] Each request's CPU time, large, within the limit for one request.
- **P74**: The scheduled jobs: on the large data, one run stays within the platform's limits for a run, also when a large group of entries expires at once. Compare few and large in queries, rows, operations on stored files, CPU time and memory. Name what grows, and up to how many entries and images the run stays within the limits.
- **P75**: No query runs inside a loop, or after another whose answer it doesn't need, where one query or a batch would do. For each that is left, name the number of round trips and what it depends on.
- **P76**: Every query uses the index that it was meant to. Reading the whole of a table that grows is right only where every row is needed.
- **P77**: Every index is used by a query, since each costs a written row for each change.
- **P78**: Rows that stay for good (those of deleted entries, of sign-ins), as many as ten years leave: a request that repeats doesn't read them each time, and they don't take the first sync of a new device past its limit.
- **P79**: Each write: rows written, few and large the same. Compare them with the rows that have to change and their indexes.
- **P80**: Operations on stored files for each image: attaching, showing and deleting one. The expensive ones happen only where they can't be avoided.
- **P81**: An image goes through the server as a stream or is small enough that holding it costs neither the memory nor the CPU limit: what the largest one accepted takes.
- **P82**: Checking the cookie, for each request that needs it, takes the fewest queries and rows that can do it, and writes a row only where the code gives a reason. It and signing in leave most of a request's CPU time.
- **P83**: [audit: needs measuring on large data] The API for other tools, large: the time, rows and size of a list, with and without a filter. A tool that asks every minute stays within the day's limits.

## Part 7: the app's size

Every change to what the browser loads: code, styles, packages and files served as they are.

- **P91**: Each package in the largest files is used by the app, and in the part that is loaded.
- **P93**: The same code twice in the output: two versions of a package, a helper in two chunks, a polyfill for a browser that the app doesn't support.
- **P94**: Code that no client runs: the server's packages, development checks, messages and data for tests.
- **P95**: CSS: no rules of the app's own that no element uses.
- **P97**: Fonts, icons and other files in `public/`: each is as small as its format allows, and used.
- **P100**: The app's JS and CSS are kept small, but size is cut only where the code stays as simple: no list kept by hand, no reliance on a tool's internals, no code written by hand in place of a library.
- **P101**: A change that ships more code gives the reason for the growth in its pull request, with the size before and after.
- **P98**: [audit: P101 asks it of each change] Each kB of growth since the last release has a change behind it whose pull request gave the reason.
- **P99**: [audit: needs measuring again; C96 of refactoring asks a change for the comment] Measure again what the numbers in the code about speed rest on (how many cards at a time, how long to wait before saving, how often to ask, the sizes and quality of images): each still holds, and its comment names the measurement with its result, or the guideline.
- **P96** (Service Worker): The Service Worker keeps what opening offline needs, and no more: compare its list with the files that the screens load. Name each large file that few people use.
