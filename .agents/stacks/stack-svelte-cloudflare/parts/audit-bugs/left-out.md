# Bugs: with the tools of this stack

What the guides on these tools hold that isn't in the criteria, and why. A name such as `bugs` is a viewpoint of the criteria.

## Svelte's pages

Breaking these rules of the best practices costs speed, size or clarity, but shows a person nothing wrong, so others ask those that apply:

- **`$state` only for what is reactive**: C62 of `refactoring`. **`$state.raw` for large objects**: P33 of `performance`. State that should be reactive and isn't is B38.
- **`$inspect.trace`**: a tool for looking, not a rule.
- **`{#key}` used sparingly**: C71 and P34. What it throws away when it runs is B4.
- **CSS variables to style a child, and values in `style:`**: how the styles are written is the project's choice.
- **`<svelte:window>` instead of `onMount` for listeners, snippets, legacy features**: C65, C27 and C72. A listener that isn't removed is B41.

Of the page on `$effect`:

- **`$effect.pre`, `$effect.tracking`, `$effect.pending`, `$effect.root`**: the page says what they do, and asks for nothing.
- **Linked values through callbacks, not effects**: B37, and C63 of `refactoring`.
