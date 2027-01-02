# Accessibility: with the tools in round brackets

## What a screen reader is given

- **1.3.1** (HTML, Tailwind): Times are in `<time>`. There is one `main`, and landmarks can be told apart. A list without bullets that isn't inside a `<nav>` has `role="list"`: Tailwind takes the bullets away, and Safari then no longer tells a screen reader that it is a list.

## Time and motion

- **M7** (CSS, Tailwind, daisyUI): Reduced motion applies to every `transition`, `animate-`, `@keyframes` and scroll in `src/`, daisyUI's own included.
