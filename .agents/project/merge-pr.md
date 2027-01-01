# Merge an approved pull request: Meep

- **When the pull request raises the version**, one more thing has to hold in step 1: the maintainer's word on the tag and the release is there, as [Releasing](../../docs/MAINTAINING.md#releasing) asks.
- **The fix of a severe security flaw** also follows [Fixing a severe security flaw](../../docs/MAINTAINING.md#fixing-a-severe-security-flaw), which says what its one approval covers, up to the release and the advisory.
- **Conflicts with the default branch**: `node scripts/pr-conflicts.ts` names the open pull requests that have one, both after a merge that went another way and for one that couldn't be compared in step 5.
