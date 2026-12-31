---
name: merge-pr
description: Merge a pull request that the maintainer approved, after checking that the approval and CI still hold, and look at what the merge changes for the other pull requests. Use when a message of the maintainer may approve a pull request, or asks to merge one.
argument-hint: "<pr>"
---

# Merge an approved pull request

The session that talks with the maintainer does this itself. A script makes the checks, moves the branch onto `main` when that has moved, and merges. What needs judgment is left to you: whether the pull request is approved, and what to do when the script stops.

Merge one pull request at a time: start the next only when the script has ended.

## 1. Is it approved?

An approval is a message from the maintainer that approves this pull request by its number, such as "584 ok". Agreement with a design, a question, an answer to yours, or an "ok" without the number isn't one: say that the pull request still needs their approval, and end here.

An approval holds for the commit that was the head when the maintainer gave it. It outlasts:

- a reworded body or commit message
- a rebase that keeps both sides of every conflict

Any other change to the content needs a new approval. `gh api repos/{owner}/{repo}/pulls/<pr> --jq .head.sha` prints the present head. When it isn't the approved commit, compare the two with `git range-diff origin/main <approved commit> <head>`, after `git fetch origin main <approved commit> <head>`. A `!` there can also mean that only the lines around the change differ. If only what an approval outlasts has changed, the present head takes the place of the approved commit below.

The fix of a severe security flaw is approved in its private fork: [Fixing a severe security flaw](../../../docs/CONTRIBUTING.md#fixing-a-severe-security-flaw) says what that approval covers.

## 2. Is anything missing?

Read the body of the pull request:

- When it mainly changes how agents work, it needs a [smoke test](../../../docs/REVIEWING.md#smoke-testing-how-agents-work), whose result stands in a comment on the pull request. Without one, tell the maintainer, and merge only after the test.
- When "Left" names something that has to come first, such as another pull request, that comes first.
- Merging closes every issue that the title, the body or a commit message names after a word such as "close" or "fix", even in "Close #1 when both are merged". For each, see whether this pull request finishes it. If it does, name it to the script with `--closes`; if not, reword the text. An issue linked by hand on GitHub's page is closed too, and the script can't see it.

To reword the body, write the whole new one to a file and run `gh api -X PATCH repos/{owner}/{repo}/pulls/<pr> -F body=@<file> --jq .html_url`. A commit message is reworded on the branch and pushed with `--force-with-lease`, which gives a new head.

## 3. Merge

Run `node .claude/skills/merge-pr/scripts/merge.ts --closes <issue> <pr> <approved commit>`, with the full commit, one `--closes` for each issue and none when it closes nothing. Run it in the background and without a time limit, or with the longest one there is: it waits for CI, again each time that `main` moves, and must not be cut off midway. The merge can't be undone. `--help` names its other options.

Once it says "Merged", go on with step 4. Otherwise nothing was merged, and it says why:

- **The head isn't the approved commit**: someone pushed. Go back to step 1.
- **Commits by someone else**: ask the maintainer whether they belong there. If so, add `--author <email>`; if not, a [`work-issue`](../work-issue/SKILL.md) agent takes them out.
- **It would also close an issue**: go back to step 2.
- **CI didn't pass on `main`**: `main` needs a repair first, so tell the maintainer. The pull request that repairs it is merged with `--skip-main-ci`: its own CI still has to pass on top of the present `main`.
- **CI didn't start on `main`**: a merge by a workflow, such as an automatic one, starts none. Add `--skip-main-ci`.
- **The rebase failed, changed the content or would drop merge commits, or CI didn't pass on the branch**: leave the fix to a separate agent, as a follow-up by `work-issue`. When the script had already pushed its rebase, it printed the new head, which takes the place of the approved commit. A test that fails without having to do with the change may be flaky: rerun it with `gh run rerun <run-id> --failed`, and start the script again.
- **Only the fork's owner can rebase**: ask the author of the pull request to do it.
- **It is a draft, closed, or goes into another branch**: tell the maintainer.
- **It stopped while merging**, such as when the connection broke: run it again. It says so if the pull request is merged already, and then step 4 still has to be done by hand, with `node scripts/pr-conflicts.ts`.

## 4. After the merge

The script brings the main checkout up to date, unless that is on another branch, and prints the other open pull requests that the merge touches. Tell the maintainer the result, and:

- For each pull request that now conflicts, or that was built on this one, start a separate agent with a `work-issue` follow-up that rebases it.
- See what waited for this merge and can start now. Work on an issue still needs [the maintainer's word](../../../AGENTS.md#hard-rules).

After a merge that the script didn't make, such as an automatic one or one on GitHub's page, run `node scripts/pr-conflicts.ts` while pull requests are open, and do the same.
