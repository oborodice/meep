---
name: merge-pr
description: Merge a pull request that the maintainer approved by its number. Use when a message of the maintainer approves a pull request or asks to merge one.
argument-hint: "<pr>"
---

# Merge an approved pull request

Only the maintainer's word on this pull request, by its number, allows the merge: [AGENTS.md](../../../AGENTS.md#hard-rules) says what counts as one, what it outlasts, and the exception for a severe flaw's fix. Without it, say that the pull request still needs their approval, and stop here.

1. Read the pull request: `gh api repos/{owner}/{repo}/pulls/<pr> --jq '.head.sha, .title, .body'`. By [Merging](../../../docs/CONTRIBUTING.md#merging), what the script can't judge is left to you: whether each issue that the merge closes is finished, and whether a smoke test is missing (its result stands in a comment: `gh api repos/{owner}/{repo}/issues/<pr>/comments --paginate --jq '.[].body'`). `gh pr view <pr> --json closingIssuesReferences` also lists an issue that was linked by hand; where GraphQL is refused, tell the maintainer that this wasn't checked.
2. Find the approved commit: the head that the maintainer saw, as you or the review named it when asking for the approval. Take the present head only when it is that commit, or when only what an approval outlasts has changed since, such as a conflict that was resolved with both sides kept. A rebase without a conflict needs no such look: pass the approved commit, and the script recognizes it. When you don't know the commit, ask the maintainer. When anything else changed, show them what, and ask for a new approval.
3. Run `node .claude/skills/merge-pr/scripts/merge.ts --closes <issue> <pr> <approved commit>`, with one `--closes` for each issue that the title, the body or a commit message closes, once you have seen that it is finished, and none when they close none. Run it in the background, since it waits for CI and must not be cut off. `--help` names the rest.
4. The last line gives the result.
   - "Merged: #…": go on with step 5.
   - "Merged, but not confirmed as what was approved": tell the maintainer at once.
   - CI of `main` itself failed: `main` needs a repair first. The pull request that repairs it is merged with `--skip-base-ci`. So is any other when CI never started on the newest commit of `main`, as after an automatic merge.
   - The head isn't the approved content: go back to step 2.
   - A conflict, content that the rebase changes, or failed CI of the pull request: a separate agent fixes it, as a follow-up by [`work-issue`](../work-issue/SKILL.md). What that changes may need a new approval.
   - Anything else: settle the reason and run the same command again. It goes on where it stopped.
5. Tell the maintainer the result. Each pull request that the script names as in conflict or stacked on this one needs a follow-up by `work-issue` that rebases it.
