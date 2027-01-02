# Performance: with the tools in round brackets

Where the platform is Cloudflare, the limit for a request is Workers' CPU time, and those for a day are Workers' requests and D1's rows. There, the database on the server is D1, and files are stored in R2. On the device, it is IndexedDB.

## Part 1: opening the app

- **P10** (Vite): A file with a hash in its name isn't downloaded again once the device has it: the browser or the Service Worker keeps it. `index.html` isn't kept like this: after a release, the device gets the new one. Where such files are cached for a long time, the answer for a missing one isn't: rules for headers can go by the address alone, and a page kept in place of a script leaves the app blank.
- **P11** (Service Worker): The Service Worker's own work at the start: its installation begins after the first entries show or doesn't delay them, and opening from the cache reads no file that isn't used.

## Part 2: using it with many entries

From Svelte's [best practices](https://svelte.dev/docs/svelte/best-practices).

- **P33** (Svelte): Values that are always replaced as a whole and are large (a list from the server, an image) are `$state.raw`, or making them deeply reactive costs nothing that can be measured.
- **P34** (Svelte): `$effect`, `$derived` and `{#key}`: none runs or draws again for a change that it doesn't use. Look at those in components that exist once per card first.
- **P35** (browsers): No size is read (`scrollHeight`, `getBoundingClientRect`, `getComputedStyle`) after a write in the same task, in a loop over cards: the browser would lay out the page once for each.
- **P36** (browsers): Listeners for `scroll`, `resize`, `pointermove` and `keydown`, and every `ResizeObserver` and `IntersectionObserver`, don't grow with the cards shown, or one event stays within the limit after many cards.
- **P37** (CSS): Animations and transitions change only `transform` and `opacity`, or run on something small, so that scrolling stays smooth while they run.

## Part 3: images

- **P48** (browsers): Object URLs, bitmaps and canvases are released.

## Part 6: the server

From D1's [limits](https://developers.cloudflare.com/d1/platform/limits/) and [use of indexes](https://developers.cloudflare.com/d1/best-practices/use-indexes/), and Workers' [limits](https://developers.cloudflare.com/workers/platform/limits/).

- **P74** (Cloudflare): The limits for a run are Workers' on CPU time, time in all, subrequests and memory, and D1's on queries, on the size of one statement and on the time of a batch.
- **P80** (R2): The expensive ones are those of class A on Cloudflare's [pricing page](https://developers.cloudflare.com/r2/pricing/).
- **P84** (Workers): [audit: shows only once deployed] What runs before the first request in a new isolate (building the schemas, the routes): the startup time is within Workers' limit, with room for growth, since a deploy beyond it is refused.

## Part 7: the app's size

- **P95** (Tailwind): What Tailwind's word matching adds stays small: it emits CSS for any word in its sources that matches a class, comments included.
- **P96** (Service Worker): The Service Worker keeps what opening offline needs, and no more: compare its list with the files that the screens load. Name each large file that few people use.
