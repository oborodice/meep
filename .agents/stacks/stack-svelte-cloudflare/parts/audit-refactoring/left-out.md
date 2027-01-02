# Refactoring: with the tools of this stack

What the guides on these tools hold that isn't in the criteria, and why. A name such as `bugs` is a viewpoint of the criteria.

## Svelte's best practices

- **`$state.raw` for large values, and `{#key}` for its cost**: speed: `performance`. What `{#key}` throws away is C71.
- **Props that change, keys of `{#each}`, effects that set state too late**: what goes wrong for a person is in `bugs` (B37 to B40). Here C63 asks only what an effect costs a reader.
- **`createSubscriber`**: what an effect may be for is C63, and no harm was found that it misses.
- **`$inspect.trace`**: a tool for looking, not a rule.
- **`export let`, `$:` and slots**: the compiler refuses or warns about them in the components that use runes.
