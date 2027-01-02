# Performance: Meep

"Large" is the large Meep, a Meep that one person has used for years: 10,000 memos of 500 characters, 1,000 more in the trash or deleted, 2,000 images, three devices whose screens show the app for 16 hours a day. "Few" is the same with 200 memos. The entries are memos, and a new one is written in the composer. "Many cards" are 200, and "many changes" 1,000. The platform's limits are those of the free plan.

The server is the Worker (`worker/`), with its tables and indexes in `worker/schema.ts`. The sizes and the quality of images are set in `shared/image.ts`. For part 7, [App size](../../../docs/CODE.md#app-size) in CODE.md names the script that measures.

## Part 1: opening the app

From [Client data and sync](../../../docs/ARCHITECTURE.md#client-data-and-sync).

- **P1** (Meep): The first screen is the sign-in screen, which needs no data.

## Part 2: using it with many entries

- **P25** (Meep): The lists are a category, the trash and all the memos.
- **P26** (Meep): `STEP` in `IncrementalList.svelte` is how many cards come at a time.
- **P30** (Meep): The group is a category with 1,000 memos. The daily jobs delete those for good 30 days later.

## Part 4: staying open

- **P57** (Meep): Reckon with 100 changes a day.

## Part 5: the data on the device and on its way

From [Client data and sync](../../../docs/ARCHITECTURE.md#client-data-and-sync) and `shared/db/`.

- **P64** (Meep): In a card, each letter writes the text alone (`keepUnsaved`). A pause saves, and so do 3 seconds of typing without one (`MAX_SAVE_WAIT_MS`); right before it, each save writes the text alone once more. In the composer each change is written, but not the images again.

## Part 6: the server

From [Platform](../../../docs/ARCHITECTURE.md#platform).

- **P78** (Meep): The rows are those of deleted memos and categories, of sign-ins and of failed sign-ins. Reckon with ten deleted memos a day.
- **P83** (Meep): The API is `/api/v1`, the list that of the memos, and the filter a category.

## Part 7: the app's size

- **P95** (Meep): What Tailwind's word matching adds stays small: it emits CSS for any word in its sources that matches a class, comments included. [Conventions](../../../docs/CODE.md#conventions) says which files Tailwind reads, and how to find the word.
