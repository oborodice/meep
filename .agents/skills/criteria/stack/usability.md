# Usability: with the tools in round brackets

## Sizes and places

- **U27** (browsers): Text fields have at least 16px: Safari on an iPhone zooms into smaller ones and stays there.

## Looks and states

- **U35** (CSS, Tailwind): Look in `src/` for `#`, `rgb`, `oklch`, `black`, `white` and a Tailwind color with a number.
- **U37** (HTML): The color of the bars is `theme-color`.

## Finding one's way

- **U63** (browsers): An installed app has no address bar: with `display: standalone`, every screen has a way back, a link from an entry leaves the app open behind it, and what a reload would repair is offered by the app.

## Fingers and keyboards of phones

- **U65** (HTML): Look at `type`, `inputmode`, `enterkeyhint`, `autocapitalize` and `autocomplete`.
- **U69** (CSS): Either `viewport-fit` leaves those places to the browser, or `env(safe-area-inset-…)` keeps them free.

## Other browsers

- **U70** (browsers): Nothing needed is missing in the oldest browsers that the app supports.
- **U71** (browsers): What browsers draw differently is settled by a style, or either look does no harm. Look at each of these that the app uses: the fields, the select and its list, the file picker, `dialog` and popovers, scrollbars, the focus ring, the gray flash of a tap.
- **U72** (browsers): Heights that mean "the screen" follow the bars of a phone's browser (not `vh`, `h-screen` or `100%` on the page): nothing needed is hidden while the bars show.
