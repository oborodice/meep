---
name: work-issue
description: Take one GitHub issue, or a described fix that has none, to a pull request in a fresh worktree, or continue an open pull request from review feedback. Use when given an issue number or a fix to implement, or an issue, a pull request and feedback to address.
argument-hint: "<issue, or what to fix> [<pr> <feedback>]"
context: fork
---

# Work an issue

First read `.agents/project/work-issue.md` and `.agents/project/working-rules.md` in the root of the project, each if it exists: they say what holds in this project beyond these pages, such as its commands.

You get an issue number or a description of what to fix, and for a follow-up also a pull request number and the maintainer's feedback. Beyond that, the issues, the pull requests and the repository are the whole record: go by them, and write everything that a later reader needs into them. Hand on only the reviews and the trial of [step 5](#5-review).

The fix of a severe security flaw follows [its own page](severe-flaw.md), which replaces every step below that pushes, opens a pull request or posts, and names what else differs. Read it before step 1; for any other work, leave it unread.

Three cases change some of the steps. Read what differs before step 1:

- You were given a description instead of an issue number, or a pull request that names no issue: [Without an issue](#without-an-issue).
- Whoever you work for can't push to the project's own repository, or `git remote -v` shows a fork of it, as `origin` or under the name `fork`: [From a fork](#from-a-fork), before you rename a remote, push or open anything.
- The project lacks any of these: tests, a type check, a lint, CI or GitHub: [What a project lacks](../working-rules/SKILL.md#what-a-project-lacks). Without GitHub, step 5 still has you write the body, since the reviewers read it, and [review-pr](../review-pr/SKILL.md#1-find-out-what-to-read) says how a review goes without `origin`.

Follow the project's AGENTS.md throughout, if it has one, and the documents that it points at for each kind of change. `docs/` stands below for the folder that holds the project's documents, whatever its name. [Language](../working-rules/records.md#language) says which language each text is in.

The skill's own scripts are in its [scripts/](scripts/) folder. Run every command from the repository's root: the main checkout's for steps 1 and 2, then the worktree's. [Running the skills' scripts](../working-rules/SKILL.md#running-the-skills-scripts) says what to write for `<skills>`; the rest stays as written. Where a `gh` command fails because GraphQL is refused, see [Without GraphQL](#without-graphql).

## 1. Read the record

Run `node <skills>/work-issue/scripts/read-record.ts <issue> [<pr>]`. It prints the issue, for new work the open and the merged pull requests that say they close it or are part of it, and for a follow-up the pull request, its comments, the text of its reviews, review comments, commits and changed files.

Leave the main checkout as it is, since someone may be working in it.

When it lists pull requests for new work, read them (`gh pr view <number>`) and build only what they leave to do. What a merged one did is on `main`, even where the issue or an open pull request still lists it as left.

For new work on an issue that is a checklist, whatever was listed, also look for each item that is left, as [Commits, pull requests and issues](../working-rules/records.md) says for a problem before an issue is opened. An open pull request for another issue may do all or part of it: read that one too.

Name all these open pull requests in the body of yours. It begins with "Closes" when nothing of the issue is left after it and them, and "Left" then says that they have to be merged first; otherwise it begins with "Part of". When nothing is left to build, end with the report and name them all. Only a task that says to build it again in spite of them goes on.

An item that an open question or a failing pull request keeps you from building is still left. One that belongs in another issue ([step 9](#9-issues)) or that needs no change isn't. One that is left out as not [worth the code](../criteria/refactoring.md#worth) counts as left until the maintainer agrees to leave it out. While any item is left, the body begins with "Part of", also when no pull request was listed.

Sometimes the work needs to know why something is as it is, or what was already decided or tried, and what you have read doesn't say. Then look further back, now or at a later step:

- Issues and pull requests, closed ones and their comments included: those the record links to, and those that touched the same code. `gh pr list --state all --search <commit>` finds the pull request a commit came from.
- The repository: `git log` and `git blame`, the commit messages, `docs/` and the comments in the code.

Look only for what is missing; this is not a reading list for every issue. When you find nothing, go by the code as it stands and say so under "Decisions" in the pull request body, instead of guessing a reason.

Done when you can state, in a few lines, what the change must do and, for a follow-up, what the feedback asks for. For a mistake that can stand in several places, that includes the others, found as [Commits, pull requests and issues](../working-rules/records.md) says, in the code of the branch that the work starts from. Where the issue names files or docs that no longer exist, the code is the source of truth.

### Check and weigh

For new work, check on the present code that each reported problem still happens. This is needed when the code it names has changed since the issue was written, when the problem was found by reading only or is rare, or when the issue leaves a choice open. Skip what the issue or a comment shows as checked and decided, on code that hasn't changed since.

- Try it where that is possible, in a worktree that `node <skills>/audit/scripts/worktrees.ts add check-<issue>` makes of `origin/main` (`--at origin/<branch>` when the work builds on another pull request) and `… worktrees.ts remove <path>` takes away. Run the app there, from that worktree's root.
- When the problem doesn't show, see that the same steps show it on the commit before the one that fixed it, with `--at <commit>`: otherwise the steps may be wrong. When you find no such commit, go by the code: a problem that it still allows is still there, only rare.
- Say under "Checked", or with the [question](#questions) when you stop, whether you tried it or only read the code.

Then weigh, as [Worth](../criteria/refactoring.md#worth) in the criteria says, the smallest change that solves each reported problem, which needn't be the one proposed, and each further place by itself. What isn't worth it stays unbuilt, unless the maintainer has decided to have it all the same (asking for the work isn't that), and for a reported problem the smaller ways are then a [question](#questions).

## 2. Set up a worktree

When the work needs [more than one pull request](../working-rules/records.md), first plan which of them build on others. Then go through steps 2 to 8 for each, and at the end once through steps 9 and 10, for all of them.

A pull request that builds on an earlier one gets `--base <the earlier branch>`; when a later one will need several, stack those too, even if they are unrelated. The others start from `origin/main`, so that none waits for one that it doesn't need. The body of the first begins with "Part of". For each later one, the earlier ones count as open pull requests that [step 1](#1-read-the-record) listed: it says how the body begins.

For new work, run `node <skills>/work-issue/scripts/setup-worktree.ts --new <branch>` with a short kebab-case name, or the name that your task gives; it creates the branch from `origin/main`. When the issue builds on another pull request, look that one up with `gh pr view <number> --json state,headRefName`, and while it is open, add `--base <its branch>`.

For a follow-up, run `node <skills>/work-issue/scripts/setup-worktree.ts <branch>` with the pull request's branch; it checks the branch out from `origin`.

Either way the worktree is the main checkout's `.claude/worktrees/<branch>`, where each `/` in the branch's name becomes a `-`. The script prints its path, and prepares it as [A new worktree](../working-rules/SKILL.md#a-new-worktree) says: when it prints that nothing was installed, that is yours to do. When a check there fails because a package is missing or has another version than the project asks for, install the packages in the worktree as the project does, then run again what ran the check.

The branch that the pull request goes into is its base, `<base>` below: the default branch, called `main` here whatever its name, or the other pull request's branch until that one is merged. `read-record.ts` prints it for a follow-up, and the scripts below find it by themselves.

In a follow-up, run `node <skills>/work-issue/scripts/squash.ts --check "<command>"…` ([step 7](#7-commit)) in the worktree before anything else. The base may have moved or been rewritten; this puts the branch's own commits on its present state, which every later diff and test needs, and with it the scripts that you run there.

An earlier run may have pushed its branch and ended before there was a pull request: your task or a comment on the issue names the branch. Go on from it instead of starting again:

- Run `node <skills>/work-issue/scripts/setup-worktree.ts <branch>`, without `--new`. When the branch builds on another pull request that is still open, then run `git branch --set-upstream-to origin/<its branch>` in the worktree: otherwise the scripts take `main` as the base. Last, run `squash.ts` there, as in a follow-up.
- Read its commits (`git log -p origin/<base>..`), and build what is missing. The steps for new work hold, and the commits count as yours: the review of step 5 covers them too.

To push before the pull request exists, so that nothing is lost when the machine goes away, commit and run `git push --force-with-lease origin <branch>`. Leave out `-u`, which would replace the base that the scripts read from the branch's upstream.

The script locks the worktree (`git worktree lock`) while you work in it, so no other agent works in it. The reviewers of step 5 only read there.

- It stops when the name is already taken by another worktree or branch: pick another name. When your task gave the name, and the branch isn't an earlier run's of this work (above), end with the report and say that it is taken.
- A follow-up reuses the worktree an earlier run left, moved to the branch on `origin`. It stops when that worktree is locked or has uncommitted changes: another agent may be using it, so end with the report and say so. When it is on another branch or on none, an earlier run is done with it: save what only it holds and someone may still need (screenshots, commits on no branch), remove it with the command in the message, and run the script again.
- `publish.ts` unlocks the worktree once CI passes. When you end before that (a question you must ask before building, or giving up), commit what is worth keeping, push it as above, name the branch and the commit in the report and in a comment on the issue, discard the rest, and unlock the worktree yourself: `git worktree unlock <path>`.

Work only in this worktree, and change or add files there only for the pull request. What a step has you make there for a while, such as the temporary screenshot test ([Screenshots](#screenshots)), stays out of the commits. Someone may be running the app in the main checkout. The worktree lacks the files with secrets that git ignores; leave it that way.

Every file you write outside the worktree, except the pull request body (step 5), goes in your scratchpad folder: `<scratchpad>/<branch>/` (each `/` in the branch's name as a `-`, as for the worktree; before there is a branch, the issue's number instead), where the scratchpad is the folder your tool gives you for temporary files.

Agents started from the same session share the scratchpad, and would overwrite or delete each other's files. Before you write the first file, look at what is already in your folder: keep the files that your task names, such as a brief, and delete the rest. An earlier run on the same branch left it, and the pull request holds what you need from that run; when there is none yet, read it before you delete it.

## 3. Screenshots before

If the change alters the UI, take the "before" screenshots now (see [Screenshots](#screenshots)).

- For a follow-up, "before" is the pull request as it stands. When you retake screenshots, first move the earlier round's to `screenshots-round<n>/` beside their folder, so the folders hold only this round.
- When the UI stays as it is, take none, here or in step 6, and say so in the report. A refactoring meant to keep the look is the exception: shoot one affected state before and after, to show it didn't change.
- When what changes lies outside the page (the system bars, the launch screen), take none, and put checking it under "Left".

## 4. Implement and test

Implement the change and its tests, or where the project has none, check it as [What a project lacks](../working-rules/SKILL.md#what-a-project-lacks) says. When it grows beyond what you weighed in [step 1](#1-read-the-record), here or through what the reviews of step 5 find, weigh it again. When it is no longer worth it, go back to the smaller change if that still solves the reported problem; otherwise it is a question, as in step 1.

- Before you build a way that nothing settles yet, also one that the issue or the plan proposes, follow [Choosing a way](../working-rules/SKILL.md#choosing-a-way). Before you write a script, or a helper of more than a few lines, by hand, also look for a package, installed or not, as C28 in the criteria on [refactoring](../criteria/refactoring.md#repetition) asks.
- When the change fixes a mistake, finish the search for the same one elsewhere ([step 1](#1-read-the-record)) before you answer the headings below: a further place can concern more of them.
- Before you write, read the detailed rules that stand in no document of `docs/`, the items of the [criteria](../criteria/SKILL.md). `node <skills>/review-pr/scripts/what-to-read.ts --headings` lists their headings. Answer each for the change that you plan, its tests included, as the list says, in a file in your scratchpad folder (step 2).
  - Then `node <skills>/review-pr/scripts/what-to-read.ts --answers <file>` prints the items under the headings that the change concerns. An item is worded for the whole codebase: write the numbers of those that your change can touch, with their viewpoint, to another file there, and write the change by them. Step 5 holds the diff against that file.
  - When it prints more than about 150 items, save the output in your scratchpad folder (step 2). `grep -n '^===' <file>` lists the line where each viewpoint and each heading begins. Read from one of these lines to the next, starting with the viewpoint's own, under which stands what its words mean. Note the numbers of each heading before you read on.
  - When the change comes to do something else than you planned, answer again, in a new file, before you go on. What the script prints for the old and the new file, compared with `diff`, shows which items are new.
- Before you add to a file that `node <skills>/audit-refactoring/scripts/measure.ts` lists among the largest, or that looks large to you where it can't measure, tell its concerns apart, as [Adding to existing code](../criteria/refactoring.md#adding-to-existing-code) asks, and write them down for "Decisions", with the one that your code belongs to or the file of its own that it goes into. Do the same with the groups of a folder that it lists as large, before you add a file to it.
- When your change makes an existing test fail, first find out whether the behavior that it checks was meant to change. Only then change what it expects or take it out, and name that behavior in the body of the pull request (T109 of the [criteria on tests](../criteria/tests.md)). Otherwise the code is what to fix.
- Check that each new test, and each whose expected result you changed, catches a break: in the worktree, break the code that it covers on purpose, one place at a time, see the test fail, and put the code back. For the test of a fixed mistake, the break is the code from before the fix (T94). A change with neither kind of test needs no break check; say so under "Checked".
  - When a test passes a break on purpose, say why under "Checked": another test covers that case (name it), or the test reads the value you changed.
- A fix for a flaky test, a check that covers every test, or a change no test can cover: check it as T93, T6 or T92 of the [criteria on tests](../criteria/tests.md) says.
- Measure the numbers the change sets, as C96 in the criteria on [refactoring](../criteria/refactoring.md#names) asks; a recent sample is enough, such as the last 20 CI runs from `gh run list` and `gh run view`, or a few local runs under load.
- Run the tests for what changed, naming their files. When you change a shared part (a component or helper used elsewhere), also run the tests of the files that import it.
- Before adding a package, look up what A70 in the criteria on [architecture](../criteria/architecture.md) asks of one, and when the change ships more code, measure by how much. Put what you find under "Decisions" and "Checked".
- At the end, run the type check, the lint and the format check too, which every commit has to pass ([The project's commands](../working-rules/SKILL.md#the-projects-commands) says where to find them).

Leave the full suite to CI. List the checks you can't do under "Left", such as those that need signing in or a real phone.

## 5. Review

First review the change yourself:

1. Move the temporary screenshot test, if there is one, to your scratchpad folder (step 2) until step 6. Then commit everything: in a follow-up, as the fixups of [step 7](#7-commit); for new work, in any form, which step 7 sorts, or as fixups once the commits are split by meaning.
   - When the base isn't `main`, run `squash.ts` (step 7) now.
   - Whatever the base, don't run it between the rounds: it moves the branch onto a newer base, and the reviewers would read that as yours. The exception is a base that was rewritten between the rounds: run `squash.ts`, then answer for the whole change in the next round, not only for the fixes. `what-to-read.ts` stops when it sees the rewriting, but not before `origin` is fetched, and never in a clone made after it. As long as it doesn't stop, the review holds, and `publish.ts` rebases at the end.

2. Fill in the [template](../working-rules/records.md#templates) for pull requests, in the [language](../working-rules/records.md#language) of pull requests, as far as it stands and with what [step 8](#8-pull-request) adds, in the file that `git rev-parse --git-path review-decisions.md` names.

   In a follow-up, first replace what an earlier run left there with the pull request's present body: `gh pr view <pr> --json body --jq .body > "$(git rev-parse --git-path review-decisions.md)"`.

   The reviewers read it last, so nothing that you hand them mentions it. Leave out what the review rounds found, those of an earlier run too, until step 8, but correct a decision that a round proved wrong before the next one.

3. Run `node <skills>/review-pr/scripts/what-to-read.ts --base <base>`. It names the functions, files and folders that the change made large, and lists the headings of the criteria, which the reviews need answered.

4. Go over the whole diff, and compare:
   - the diff with each point the issue asks for, except what the issue or its comments deferred or dropped, what a merged pull request already did, and what the open ones that the body names cover ([step 1](#1-read-the-record))
   - the diff with the project's AGENTS.md, the rules in `docs/` that it touches, the rules for [commits and pull requests](../working-rules/records.md), and the items that you noted in step 4
   - each function, file and folder that the script named with the items that it gives for them

   Add what is missing, or name what you leave out under "Decisions". For an item or a rule of the project that the change breaks or loosens, that isn't enough: go by [A change that breaks an item](../criteria/SKILL.md#a-change-that-breaks-an-item).

5. What the work taught you goes in `docs/` only when it passes the test in [Where text goes](../criteria/docs.md#where-text-goes) (W51), and in AGENTS.md only when it passes the one for [AGENTS.md](../criteria/docs.md#agentsmd) (W61, W94). For a rule, [Where rules go](../working-rules/where-rules-go.md) says which place it gets; say why under "Decisions".

Then eyes that didn't write the change review it, with the [review-pr](../review-pr/SKILL.md) skill:

1. Commit again. Read the whole diff and answer the headings anew, for what the change does: not the answers of step 4, which were for a plan. Write them to a new file in your scratchpad folder (step 2), and run the script again with `--answers <file> --briefs`. Hand on each brief that it prints, as [Handing work on](../working-rules/SKILL.md#handing-work-on) says.
2. What a review calls private or in doubt stays out of the pull request, as in step 9.
3. Fix the rest of what they find, and the same mistake elsewhere, as [Commits, pull requests and issues](../working-rules/records.md) says, or open an issue (step 9) when the fix would outgrow this pull request. What stands under "Outside the viewpoint" goes the same way, or into an issue when this change didn't cause it.
   - When you don't fix a finding, write the reason where the next reader needs it: in a comment at that place, or under "Decisions" in the file with the body; for one that isn't worth its fix, always there. An exception that no rule granted before the change is a [question](#questions) for the maintainer, not a decision. So is each item that [the change breaks](../criteria/SKILL.md#a-change-that-breaks-an-item) and you don't fix, also when you would open an issue for it.
4. What they couldn't prove, or leave to a person: settle it, or put it under "Left".
5. Go back to 1, now with answers for the fixes alone: for what changed since the second commit of the diff that the last round read. Each reason for a "no" says so and names that commit.
   - When nothing changed, since you fixed nothing and answered every finding, the rounds end there: say so under "Checked".
   - Go on until a round finds nothing but what is already such a question or stays out of the pull request. Stop after five rounds and put what is left under "Left" in the pull request body, except what is private or in doubt, and an item that the change still breaks or a rule that it loosens, which is a question.

Last, when the change is one that [smoke-test](../smoke-test/SKILL.md) asks to try, try it as that skill says. Fix what it shows, and have the fixes reviewed in another round, also after the fifth. Once the pull request is open (step 8), post the result there as a comment.

## 6. Screenshots after

If the UI changed, take the "after" screenshots with the same states and sizes as before. Look at them, and compare them with existing parts that do the same job.

When the issue leaves a visual choice open, it is a [question](#questions) for the maintainer. Screenshot every option, the chosen one included, in `options/<option>/`, in the states where the options differ, with the same file names as `after/`. Apply an option you didn't build with `style` or attributes from the temporary test. An option that keeps things as they are needs no folder; point at `before/`.

## 7. Commit

- Split commits by meaning, as [Commits, pull requests and issues](../working-rules/records.md) describes.
  - For new work not yet split, run `git reset $(git merge-base --fork-point origin/<base> HEAD || git merge-base origin/<base> HEAD)`, which moves the branch back to where it started and keeps the changes, then stage each meaning with `git add <path>…` and commit it in turn.
  - When one file holds two meanings, copy its final version to your scratchpad folder (step 2), write its first version, stage and commit it, then put the final version back.
- Follow-up, or new work already split: commit each change with `git commit --fixup <commit>`, naming the commit it belongs to, then run `node <skills>/work-issue/scripts/squash.ts --check "<command>"…`, with each of [the project's commands](../working-rules/SKILL.md#the-projects-commands). It fetches `origin/<base>`, moves the branch onto it, folds the fixups into their commits and, since a rebase skips the pre-commit hook, runs those commands, up to the first that fails.
  - With nothing to fold in, leave it out here: `publish.ts` ([step 8](#8-pull-request)) does the rest of that too.
  - When it stops on a conflict, see [Conflicts](#conflicts); when a check fails on the default branch too, see [step 8](#8-pull-request).
  - A fixup takes everything staged, a `git mv` included: stage each change's files just before its fixup.
  - Add a commit only for a new meaning, such as the same mistake fixed elsewhere.
  - When one file's change belongs to two commits, fix up each part in turn, as for two meanings in new work.
  - When a commit's message has to change, such as a subject that no longer fits, whichever commit it is, add an empty commit: `git commit --allow-empty -m "amend! <old subject>" -m "<new subject>"`, with the attribution lines as further `-m`. `squash.ts` replaces that commit's whole message with all but the first line of this one. (`git commit --fixup=reword:<commit>` does the same but refuses `-m`.)
  - When the commits need a new order, a new commit before an existing one, or an existing one dropped, rebuild them as for new work.
- After the one-line subject, add any attribution lines your tool asks for.

## 8. Pull request

Finish the body in the file that [step 5](#5-review) names, and run `node <skills>/work-issue/scripts/publish.ts --label <label> --check "<command>"… <body-file> "<title>"`, with the same commands as for `squash.ts` ([step 7](#7-commit)). The label is the one that [Commits, pull requests and issues](../working-rules/records.md) gives the pull request.

- It stops when a section (`## `) of the [template](../working-rules/records.md#templates) is missing or empty, or still holds the template's comment, and when it isn't known that the branch may be public: its message says what to do.
  - Otherwise it fetches `origin/<base>` and rebases the branch onto it, so the pull request doesn't open already conflicting.
  - Next it stops when a commit message holds more than a one-line subject and attribution lines; [step 7](#7-commit) says how to reword it. Last, it runs the commands that you gave it. When it stops on a conflict, see [Conflicts](#conflicts).
- When one of these checks also fails on the default branch, without your change, that branch needs its repair first, as step 4 of [`merge-pr`](../merge-pr/SKILL.md) says. Don't open the pull request another way: until that repair is merged, the work ends with the report, as [step 2](#2-set-up-a-worktree) says for ending before CI passes.
- It pushes the branch with `--force-with-lease`, then creates the pull request or updates its body, with the title and the label you pass.
  - It first names each file that needs a reason for its [length](../criteria/refactoring.md#size) (C84), without stopping, also when the body already gives it.
  - Git refuses the push ("stale info") when the branch on GitHub holds commits that this clone hasn't fetched: someone else pushed there. Any fetch in this clone, another agent's too, lets the next push overwrite them without a word. So run `git fetch --prune origin`, read them (`git log HEAD..origin/<branch>`, which also lists your own as they were before a rebase: leave those out) and take them over before you run the script again, or end with the report when someone is still at work there.
  - When `origin/<branch>` is gone after that fetch, the branch was deleted on GitHub, and the script can push it anew, with `--make-public` in a clone that didn't make the branch.
- It waits for CI, as far as the project [has one](../working-rules/SKILL.md#what-a-project-lacks), and prints the URL and the checks. CI can take ten minutes, so give the command a long timeout. When the required checks pass, it unlocks the worktree (step 2). A pull request into another branch than `main` has no required checks, so there all of them count.
- The title is the commit subject when there is one commit, else a summary in the same style.

In a follow-up:

- Open the issues of [step 9](#9-issues) first, since the pull request is there to name: the body and the reply then hold their links from the start.
- Rewrite the whole body so it describes the pull request as it now stands. Mark numbers you didn't measure again as coming from an earlier round.
- Pass the title only to change it, but the label each time: the one that fits all that the pull request now changes.
- Reply to the feedback with `gh pr comment <pr>`: what changed, and what you didn't do and why.

Beyond what the template asks for, the body holds:

- "Decisions": when the change adds a file, a state or a special case, what that costs from now on and why it is worth it, in a line.
- "Decisions" also holds what you [recommend](../working-rules/SKILL.md#what-a-project-lacks) to a project that lacks tests, a type check, a lint or CI. It gets no issue of its own.
- "Checked": the number of review rounds, those of earlier runs included, what they found in a line, and whether the last one found nothing; and, when the change touches what the page shows or loads, the warnings and errors that the browser then gives.
- "Left": first, when the base isn't `main`, the pull request that has to be merged before this one. Then items from capped review rounds and follow-ups, each with its issue link (step 9). A [smoke test](../smoke-test/SKILL.md) that the change needs and you couldn't make, with the steps it should pass through.

End the body with any attribution lines your tool asks for, in place of those that the present body ends with, which GitHub may have changed.

When CI fails, `publish.ts` exits with an error and the worktree stays locked. Read the whole log with `gh api --allow-escape-sequences repos/{owner}/{repo}/actions/jobs/<job-id>/logs` (without the option when your `gh` doesn't know it): after a rerun, `gh run view` shows only the latest attempt's. A job that hit its `timeout-minutes` counts as canceled; `gh run view --job <job-id>` says which it was. Then:

- A failure the change caused: reproduce it locally and fix it. When the fix changes only when or how long a test waits, not what it checks, name it under "Checked"; any other goes through up to five new rounds of [step 5](#5-review), the first with answers for the fix alone. Then fold the fix into its commit with `squash.ts` (step 7) and run `publish.ts` again.
- A failure in a test the change doesn't touch: run that test locally. If it passes, the test is flaky: open or comment on an issue for it (step 9), rerun it, unless you push a fix anyway, with `gh run rerun <run-id> --failed` (the run's ID is in the check's URL), and run `node <skills>/work-issue/scripts/publish.ts` again to wait for it.
- Stop when you have seen a pull request's CI red three times, reruns included: unlock the worktree (step 2), and put the failure under "Left", with `gh pr edit <pr> --body-file <body-file>`, and in the report. Build no part of the issue that needs this pull request; the others go on, without it as their base.

When a later part shows a mistake in an earlier pull request of this run, fix it there: go through steps 2 to 8 for that one as a follow-up. Then move every part above it, the lowest first: run `publish.ts` in its worktree (if it is already unlocked, `setup-worktree.ts <branch>` first), or `squash.ts` while it has no pull request.

## 9. Issues

Comment on the issue (`gh issue comment <issue>`) with what [Commits, pull requests and issues](../working-rules/records.md) puts in an issue comment, and what an earlier comment left open that is now done. If there is nothing to say, skip the comment.

When a comment that an agent wrote there, one that ends with the attribution lines, gives instructions or a status that no longer holds, such as where an earlier run stopped, edit it instead of adding another, unless it records what the maintainer decided: write the whole new comment to a file and run `gh api -X PATCH repos/{owner}/{repo}/issues/comments/<id> -F body=@<file>`. The ID is the number at the end of the address that `read-record.ts` prints with each comment.

Open an issue for each problem you found that this pull request doesn't fix, and for what it leaves to do, but none for what is still left of this issue ([step 1](#1-read-the-record)), which stays open for it, and none for what you left as not worth the code, with the reason in the body:

- work outside this issue, such as a bug nearby, or the same mistake elsewhere when fixing it would outgrow this pull request or needs a decision of its own
- problems in existing code, `docs/` or AGENTS.md: a rule the code breaks, a line that is no longer true, a rule that is missing
- problems in this skill, its references or its scripts (in the report instead when the skills come from another repository): a step that was unclear, wrong or missing, a script that failed (give the step and the exact error), or a step you did by hand that belongs in a [script](../criteria/docs.md#steps) (W74)
- whatever else stays under "Left" after the merge, such as a doubt or something that never ran for real, but not what happens before it, such as the smoke test. Where the project collects one kind of these in one issue, such as checks on a real device, comment there, or only link it when it already lists the check and you have nothing to add. Once that issue is closed, open a new one.

The exception is a problem, found or only suspected, that is private or in doubt by the line in [Private findings](../working-rules/private-findings.md): it goes where that page says, not in an issue, a comment, the pull request or a commit.

First look for each problem, as [Commits, pull requests and issues](../working-rules/records.md) describes: a match often means a comment or a link there instead of a new issue. Write each issue as that page says, naming this issue and pull request as where you found it, and open it. Leave out what this pull request already fixes. Then add the links that the body lacks with `gh pr edit <pr> --body-file <body-file>`, not `publish.ts`, which would wait for CI again.

## 10. Report

End with this report, in the language that [Language](../working-rules/records.md#language) gives it. Keep it short: a few bullets per item, no headings beyond the items.

- the URL, the full commit of the head and the CI result of each pull request
- the screenshot paths (before, after and options), as absolute paths
- the issue comment, if any
- what is left
- the issues opened or commented on, as URLs
- the problems that step 9 keeps out of the issues, as [Private findings](../working-rules/private-findings.md) asks: what someone could do, where, the evidence or what would settle it, a proposal, and any doubt whether it is private
- last, the [questions](#questions) for the maintainer, numbered

## Questions

When a choice belongs to the maintainer (a behavior the issue leaves open, a look, a trade-off), ask it as a question with options:

- Number the options, each with its upside and downside in a line, and mark one "(recommended)" with the reason.

- If the work can go on, build the recommended option, and put the question under "Decisions" in the pull request body as well as in the report. The maintainer's answer comes back as feedback for a follow-up.

- Leave it unbuilt in these cases:
  - The options lead to different work, so that a wrong guess would waste most of it.
  - Nothing that the issue reports still happens, or even the smallest change that solves the problem isn't worth the code. The question then gives what you found and recommends doing less or closing the issue as not planned; only the maintainer decides to close it.

  First finish the pull requests that don't depend on the answer, if there are any, and step 9 for them. Then end with the report and the question. The question also goes in a comment on the issue ([step 9](#9-issues)), in a follow-up on the pull request, and so does the maintainer's answer before the work starts again.

## Conflicts

`squash.ts` (step 7) and `publish.ts` (step 8) rebase onto `origin/<base>`. When a commit conflicts with what the base gained, or a fixup with a later commit of the branch, they stop with the rebase in progress and list the files that conflict. Resolve them so that both sides' behavior and rules are kept:

- Resolve each file, `git add` it and run `git rebase --continue`. The rebase may stop again at a later commit; repeat until it finishes.
- Run the tests of every file the conflict touched and of the files that import them, as in step 4, and measure the size again when the conflict touched shipped code.
- Run the script that stopped again. It rebases, now with nothing to resolve, and runs the commands that you give it. Run by hand what else the project's pre-commit hook checks in the files that the conflict touched.
- Under "Checked", name the files that conflicted and what each side kept, and update the measurements in the body that the conflict changed. When the two sides' behavior or rules can't both hold, it is a [question](#questions).

## Without an issue

The description that you were given takes the place of the issue: weigh it as step 1 says.

- Instead of running `read-record.ts`, look for an issue or an open pull request about the same problem, as [Commits, pull requests and issues](../working-rules/records.md) says. Where there is an open issue, work on that one, by the steps as they stand. One that was closed as not planned makes the work a [question](#questions), unless its reason no longer holds; one that was fixed but is back is named in the body. A pull request counts as one that step 1 listed. For a follow-up, give `read-record.ts` the pull request's number twice.
- Before there is a branch, use the name that you will give it where a step names a folder by the issue's number.
- The body of the pull request has no "Closes" or "Part of" line, and "What changed" gives the whole problem, since nothing else does. What is left of it goes in a new issue (step 9).
- There is no issue to comment on. A [question](#questions) that stops the work goes in the report, and in a follow-up also on the pull request.

## From a fork

"The project's repository" is the one that the fork was made from. An address with an earlier name or owner of it is no fork: the first command [below](#the-remotes) then answers with the present name, and you go on with step 1.

When it is a fork, first settle where the pull request goes. What the person you work for said decides; when they said nothing of it, a remote named `fork` means into the project's repository. When neither tells, ask them, and until they answer, build nothing, rename no remote, push nothing and open nothing: the base depends on the answer. When you can't ask, end with the report and that question.

### The remotes

```sh
gh api repos/<owner>/<name> --jq '.full_name, .parent.full_name'   # of a remote's address: its present name and, for a fork, what it was made from
gh api 'repos/{owner}/{repo}' --jq .full_name   # the repository that gh takes
gh repo set-default <owner>/<name>   # when it is the wrong one
```

- Into their own fork: `origin` is the fork, no remote is named `fork`, and `gh` takes the fork.
- Into the project's repository: `origin` is that repository, `fork` is theirs, and `gh` takes the project's. In a clone of the project's repository, `gh repo fork --remote --remote-name fork` makes the fork and adds it. In a clone of the fork, run `git remote rename origin fork`, `git remote add origin <address of the project's repository>` and `git fetch origin`.

### Into their own fork

The steps go as they stand, without renaming anything. First see that the remotes and `gh` are as [above](#the-remotes), or issues, comments and the pull request could go to the project's repository. When the remotes are others, work in a new clone of the fork instead.

- Issues may be switched off in a fork, and looking for one then ends with an error. Look for a pull request about the same problem with `gh api 'repos/{owner}/{repo}/pulls?state=open' --paginate --jq '.[] | "#\(.number) \(.title)"'`, work [without an issue](#without-an-issue), and name in the report what would go in one. The numbers of issues in the project's texts are those of the project's repository: read one with `gh api repos/<owner>/<name>/issues/<number>`, and post nothing there.
- Actions may be switched off too. `publish.ts` then ends with an error that the checks weren't seen, though the pull request is open. Unlock the worktree (step 2), and say in the report that CI hasn't run.

### Into the project's repository

First see that the remotes and `gh` are as [above](#the-remotes), and put right what isn't. `origin` is then the project's repository, as every step expects, and the scripts push your branch to `fork` and open the pull request from there.

- Your own branch is at `fork/<branch>` wherever a step says `origin/<branch>`, you fetch it with `git fetch --prune fork`, and you push it yourself with `git push --force-with-lease fork <branch>`. The base stays `origin/<base>`.
- A pull request can't build on another one of yours, since GitHub takes the base only from the repository that the pull request goes into. Plan each to stand alone, and leave what needs an earlier one until that is merged.
- GitHub ignores the label of someone without write access. Pass it all the same: the scripts ask for it.
- CI may wait until the maintainer allows it to run. `publish.ts` then ends with an error that the checks weren't seen, though the pull request is open. Unlock the worktree (step 2), and say in the report that CI hasn't run.
- You can't rerun CI, nor edit a comment that someone else's agent wrote. Leave the rerun of a flaky test to the maintainer, under "Left", and add a comment of your own.
- Issues and comments go out under the name of the person you work for. Apart from the pull request and comments on it, post only what they agreed to, and name the rest in the report.

## Without GraphQL

Some places let `gh` use only GitHub's REST API. The scripts of this skill and `gh run` work there, but `gh pr` and `gh issue` mostly don't. Use these instead. `gh` fills in `{owner}` and `{repo}` with the public repository that it takes, so for [the fix of a severe flaw](severe-flaw.md), write the fork's `<fork>` in place of `{owner}/{repo}`.

- Read a pull request: `gh api repos/{owner}/{repo}/pulls/<pr> --jq '.title, (if .merged then "merged" else .state end), .head.ref, .body'`
- Save only its body to a file ([step 5](#5-review)): `gh api repos/{owner}/{repo}/pulls/<pr> --jq .body > <file>`
- Find the pull request that a commit came from: `gh api repos/{owner}/{repo}/commits/<commit>/pulls --jq '.[].number'`
- Open a pull request, where `publish.ts` isn't used: `gh api repos/{owner}/{repo}/pulls -f title='<title>' -f base=<base> -f head=<branch> -F body=@<file> --jq .html_url`
- Rewrite a pull request's body: `gh api -X PATCH repos/{owner}/{repo}/pulls/<pr> -F body=@<file> --jq .html_url`
- Read the comments of an issue or a pull request: `gh api --paginate repos/{owner}/{repo}/issues/<number>/comments --jq '.[] | .user.login, .body'`
- Read the text of a pull request's reviews: `gh api --paginate repos/{owner}/{repo}/pulls/<pr>/reviews --jq '.[] | .user.login, .state, .body'`
- Comment on an issue or a pull request: `gh api repos/{owner}/{repo}/issues/<number>/comments -F body=@<file> --jq .html_url`
- Set the repository that `gh` takes, as `gh repo set-default` does: `git config --unset remote.<the other>.gh-resolved`, which fails when nothing was set, then `git config remote.<its remote>.gh-resolved base`

## Screenshots

Take them of the real app, with a temporary test or script that opens it. Placing components in a hand-made frame gives the wrong spacing and widths.

- Keep them in a folder that git ignores: `before/`, `after/` and `options/<option>/`.
- Cover the light and dark themes, and narrow and wide widths, in the states the change affects, those on a touch device included. Name each file by what it shows (`dark-narrow-editing.png`), the same in `before/` and `after/`.
- A keyboard focus ring shows only after keyboard use: move the focus with Tab, or press a key before focusing from code.
- Shoot the whole page.
- Before each shot, wait for anything that appears late and for animations.
- Between the before and after shots, keep the temporary test in your scratchpad folder (step 2), outside the worktree, so checks and commits don't pick it up; copy it back for the after shots. Delete it at the end.
