# Bugs: with the tools in round brackets

## Values at the edges

- **B19** (JavaScript): Look for `if (x)`, `||` and `??`.

## Timing

- **B31** (JavaScript): Read what follows each `await` and `.then` that changes state, and ask what may have changed since.
- **B34** (browsers): A removed element gets no `mouseleave` or `blur` that the state could count on.

## Svelte

- **B37** (Svelte): `$derived`, not `$effect`, computes a value from others. Where an effect sets state, look for a moment when the old value shows or is used, for a loop, and for typed text it overwrites.
- **B38** (Svelte): An effect or `$derived` runs again for everything it depends on: a value read only in one branch, after an `await`, through `untrack`, or in a plain variable, `Map` or `Set` isn't followed.
- **B39** (Svelte): A component whose props change without it being made again shows the new ones: values taken from a prop once, at the start, and the comments that allow it.
- **B40** (Svelte): The key of each `{#each}` is unique and stays with its entry, never the index. Try equal entries, and see that focus, scroll and half-typed text stay with the right one.
- **B41** (Svelte): What an effect, an attachment or `onMount` starts ends with it: listeners, observers, object URLs, timers.
- **B42** (browsers, Svelte): Going through the whole app leaves the console clean: no exception, no unhandled rejection, no Svelte warning.
- **B65** (Svelte): `bind:this` goes to an object or class property only when the property is `$state`: otherwise the dev build warns (`binding_property_non_reactive`). A class that only reads the element keeps it with `{@attach}` and forgets it when it is removed.
- **B66** (Svelte): Removing a component also removes its `<svelte:window>` listeners: no other screen relies on them.

## The Worker on its own

- **B54** (SQL): The queries are right for `NULL` and for equal values in the order.

## Browsers

- **B64** (browsers): Code that relies on something browsers differ in says so and handles each: the order of `blur`, `click` and focus, events of removed elements, what IndexedDB and the clipboard accept, sharing files. List the places where Safari or Firefox could differ, for a person to try.
