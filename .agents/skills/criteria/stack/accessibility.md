# Accessibility: with the tools in round brackets

## With the keyboard alone, and where the focus goes

- **M1** (HTML): The page itself is `body`, and the heading takes the focus with `tabindex="-1"`.

## What a screen reader is given

- **1.3.1** (HTML, Tailwind): Times are in `<time>`. There is one `main`, and landmarks can be told apart. A list without bullets that isn't inside a `<nav>` has `role="list"`: Tailwind takes the bullets away, and Safari then no longer tells a screen reader that it is a list.

## What is announced

- **M5** (HTML): A button that can't be used for a while and stays `disabled` can't have the focus at that moment.

## Forms and mistakes

- **1.3.5, 3.3.8** (browsers): The password field tells the browser what it is, so a password manager can fill it, and pasting works.

## Time and motion

- **M7** (CSS, Tailwind, daisyUI): Reduced motion applies to every `transition`, `animate-`, `@keyframes` and scroll in `src/`, daisyUI's own included.
