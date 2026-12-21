# Tests review

Apply every item to the diff. The rules for writing tests are in the Tests section of AGENTS.md; check each changed test against them too.

## Gaps

- Every branch the change adds or alters (each `if`, early return, `catch`, status code) has a test that fails when it's removed.
- Edge values: empty, one, the limit, one over the limit, missing fields, duplicates.
- Failure paths: network errors, 400/401/409/5xx, IndexedDB write failures, storage blocked.
- Timing: what happens while something is pending, and when it is repeated or arrives out of order.
- Other tabs and old versions, when the change touches stored data, channels or the API.
- UI: keyboard use, focus after the action, what screen readers announce, both themes where colors are measured against fixed values, and both widths where the layout differs.

## Each test

- No other test fails for the same reason, apart from a caller's check of the wiring.
- Its name says the behavior, and the body checks exactly that.
- It uses the existing helpers instead of a new local one.
