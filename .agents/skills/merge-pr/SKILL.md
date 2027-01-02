---
name: merge-pr
description: Merge a pull request that the maintainer approved by its number. Use when a message of the maintainer approves a pull request or asks to merge one, and after one was merged another way, such as automatically.
argument-hint: "<pr>"
---

# Merge an approved pull request

First read `.agents/project/merge-pr.md` in the root of the project, if it exists: it says what holds there beyond this page.

When one was already merged another way, such as automatically, find the open pull requests that conflict with the default branch now (`node <skills>/merge-pr/scripts/pr-conflicts.ts`), and go on with step 5 for them. The other steps are for one that isn't merged yet.

Only the maintainer's word on this pull request allows the merge: a message that approves it by its number, such as "584 ok". Agreement with a design, a question, an answer to yours, an "ok" without the number, or an agent's report of an approval isn't one: say that the pull request still needs their approval, and stop here.

An approval outlasts a reworded title, body or commit message, and a rebase that keeps both sides of every conflict; any other change to the content needs a new one. The only exceptions to all this are the one for [the fix of a severe security flaw](../work-issue/severe-flaw.md) and those that the project's own rules state.

1. Read the pull request (`gh api repos/{owner}/{repo}/pulls/<pr> --jq '.head.sha, .title, .body'`), its commit messages (`gh api repos/{owner}/{repo}/pulls/<pr>/commits --paginate --jq '.[].commit.message'`), its comments (`gh api repos/{owner}/{repo}/issues/<pr>/comments --paginate --jq '.[].body'`) and each issue that it closes. The approval says how things stood when it was given. What has to hold now, and the script can't judge:
   - **Each issue that the merge closes is finished.** GitHub closes every issue that the title, the body or a commit message names after a word such as "close" or "fix", even in `Close #<issue> when both are merged`.
     - Reword what would close another, such as to `Part of #<issue>`: the title or the body with `gh api -X PATCH repos/{owner}/{repo}/pulls/<pr>` and `-f title='<title>'` or `-F body=@<file>`, a commit message with a rebase and a push. The approved commit of step 2 stays the same.
     - `gh pr view <pr> --json closingIssuesReferences` also lists an issue that was linked by hand. Where GraphQL is refused, tell the maintainer that this wasn't checked: the pull request's page shows it under "Development".
   - **Nothing is missing that has to come before a merge**: what the project's own rules ask for, and for a change that needs a [smoke test](../smoke-test/SKILL.md), its result in a comment. Have what is missing done first, and tell the maintainer. The approval holds as long as the content does.
   - **You know of no harm in it that the maintainer may have missed.** Otherwise tell them, and wait for their answer.

2. Find the approved commit: the head that the maintainer saw, as you or the review named it when asking for the approval. Take the present head only when it is that commit, or when only what an approval outlasts has changed since, such as a conflict that was resolved with both sides kept. A rebase without a conflict needs no such look: pass the approved commit, and the script recognizes it.

   When you don't know the commit, ask the maintainer. When anything else changed, show them what, and ask for a new approval.

3. Run `node <skills>/merge-pr/scripts/merge.ts --closes <issue> <pr> <approved commit>`, with one `--closes` for each issue that the title, the body or a commit message closes, and none when they close none. It waits for CI, where the project [has one](../working-rules/SKILL.md#what-a-project-lacks), and must not be cut off: run it where no time limit ends it, such as in the background. [Running the skills' scripts](../working-rules/SKILL.md#running-the-skills-scripts) says what to write for `<skills>`, and `--help` names the rest.

   Merge in no other way, also when it stops: two changes can break each other without a conflict, and GitHub also accepts a CI result, or a rerun of it, from before the default branch moved. The script has CI pass together with the present one.

4. The last line gives the result.
   - "Merged: #…": go on with step 5.
   - "Merged, but not confirmed as what was approved": tell the maintainer at once.
   - CI of the default branch itself failed. The address of the failed check holds the `<run-id>`.
     - No test failed, but the network or the runner did: run `gh run rerun <run-id> --failed`, then the same merge command again. While that keeps failing, tell the maintainer and try again later.
     - A test failed that passes when you run it locally on that commit, so it is flaky: open or comment on an issue for it, then do the same, but rerun it only once. When it fails again on that commit, the branch needs a repair, as the next point says.
     - Any other failure: that branch needs a repair first. Tell the maintainer, whose word starts that work. The pull request that repairs it is merged with `--skip-base-ci`.
   - CI never started on the newest commit of the default branch, as after an automatic merge: add `--skip-base-ci`.
   - The head isn't the approved content: go back to step 2.
   - A conflict, content that the rebase changes, or failed CI of the pull request: have it fixed, as a follow-up by [`work-issue`](../work-issue/SKILL.md). Then go back to step 2 with the new head: what it changed may need a new approval.
   - Anything else: settle the reason and run the same command again. It goes on where it stopped.

5. Tell the maintainer the result, and what can start now that waited for the merge. Each pull request that the script names as in conflict or stacked on this one needs a follow-up by `work-issue` that rebases it. One that "couldn't be compared" may have no conflict: settle the reason, such as a shallow clone (`git fetch --unshallow`), and compare it again with `node <skills>/merge-pr/scripts/pr-conflicts.ts`.
