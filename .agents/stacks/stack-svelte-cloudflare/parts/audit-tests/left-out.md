# Tests: with the tools of this stack

What the guides on these tools hold that isn't in the criteria, and why. A name such as `bugs` is a viewpoint of the criteria.

## Vitest's pages

Read on 2027-01-02, some of them in part, and Snapshots with them. The other pages of its guide weren't read.

- **Replacing child components**: T19 keeps them real.
- **Mock Service Worker for requests**: another package. T24 compares the answers with the real server's.
- **Random input made by a tool (property-based tests)**: another package. T88 names the edges.
- **Snapshots**: they accept any output once, a wrong one too.
- **Groups by function, and files split at a few hundred lines**: style, or `refactoring`.
- **How to write a prompt**: says nothing about what a good test is.
- **Replacing a module by `vi.mock(import(…))`, not by its path as text**: the type check then sees a path that doesn't exist, but not a stand-in with an unknown name, which `satisfies` (T21) stops.

## Oxlint's rules for tests

- **Skipped, focused and commented-out tests**: Oxlint's rules for Vitest stop the first two. `test-spots.ts` prints commented-out tests, and skipped ones let through with an `oxlint-disable` comment.
- **The remaining rules of Oxlint for tests**: about style.
