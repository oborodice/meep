---
name: smoke-test
description: Find out whether a pull request that changes how agents work, such as a skill, the criteria, AGENTS.md or a step that every change follows, has to be tried out, and try it with agents that don't know what is tested. Use when you have made such a change, before you ask the maintainer to review it, before merging one whose pull request lacks the result, and when asked for a smoke test. Not for testing the app or its code.
argument-hint: "<pr or branch>"
---

# Smoke-test how agents work

First read `.agents/project/smoke-test.md` in the root of the project, if it exists: it says what holds there beyond this page.

A review shows whether the text of a skill or a rule holds together, not whether it leads an agent to good work. So whoever makes a change that is mainly about how agents work tries it before asking the maintainer to review it, and puts the result on the pull request.

Whoever merges it sees that the result is there, and tries only what is missing. A change that the result names as unused doesn't count as missing: whoever presents the pull request tells the maintainer about it, and it is tried only when they ask.

What is said here of `docs/` holds for the project's documents wherever they are.

## 1. See whether it needs one

A pull request needs a smoke test when it mainly changes one of these:

- a skill, its scripts or its file in `.agents/project/`, this one included; the [criteria](../criteria/SKILL.md) only when more changes than single items: a heading, which items a reader gets, or how they are read
- AGENTS.md
- a rule or step in `docs/` that agents follow whatever the issue is about, such as how to run the checks

Other changes to `docs/` need none: what the app does, a fact about the code, or a rule or step for only one part of the app or one kind of code. A pull request that changes only the project's own scripts, which belong to no skill, needs none either when they have tests of their own, since the steps that call them stay the same.

## 2. Choose the way

Go by what changed:

- For an audit skill or the criteria, run [`audit`](../audit/SKILL.md) with `dry-run` on a viewpoint that passes through the changed text. When only a script and the lines that describe it changed, running that script on the real app or code is enough.
- For [`review-pr`](../review-pr/SKILL.md), run it on a change with mistakes put in on purpose, some against the headings of the criteria that hold for every change and some that only an item under another names, and on one without. Its own worktree holds the reviewed change, not `origin/main`; the rest of [step 3](#3-run-it) applies as it stands.
- For [`merge-pr`](../merge-pr/SKILL.md), [`work-milestone`](../work-milestone/SKILL.md), this skill, or a rule on the session that talks with the maintainer, such as who writes a change, when work starts or what approves a merge, give new sessions the situations that the rule is about, one message of the maintainer's at a time, in one of two ways:
  - On paper: the session only answers what it would do and where it would wait. No command runs, so check its answers.
  - In a [throwaway copy with the stand-in for `gh`](#a-copy-with-the-stand-in-for-gh): the session can go on without reaching GitHub. A change to merge-pr's script needs this way.
- For anything else, run [`work-issue`](../work-issue/SKILL.md) once as new work on a small open issue whose work uses what changed, not only the step around it, then as a follow-up on the pull request it opens. Only the maintainer names a real issue for this. When they haven't, don't wait: make up a small one, and run it in a [throwaway copy with the stand-in for `gh`](#a-copy-with-the-stand-in-for-gh). Write the follow-up's feedback yourself.

### A copy with the stand-in for `gh`

Run `throwaway-copy.ts` ([how](../audit-bugs/SKILL.md#scripts-in-a-throwaway-copy)) in the pull request's worktree, with everything committed. The copy's `main` is then the pull request's commit, so whoever works there reads everything in the copy.

Tell whoever works there to put `<your folder>/bin` first in PATH, in every shell, to run `unset GH_REPO` where that is set, and to send nothing with `gh` that names a repository or needs none. Put it there yourself too, then open the made-up issue in the copy with `gh api 'repos/{owner}/{repo}/issues' -f title='<title>' -F body=@<file> -f 'labels[]=<label>' --jq .html_url`.

- The `gh` there is [`stand-in-for-gh.ts`](scripts/stand-in-for-gh.ts). It keeps issues, pull requests and comments in `<your folder>/github.json`, says that CI passed on whatever was pushed, and sends nothing. It knows what `work-issue` needs from an issue to a follow-up, except GitHub's search, and what the record of an audit needs. Anything else fails and names the command. It needs `jq`, and one call at a time: of two that write at once, one may be lost.
- What only your trial needs, such as a merge, red CI or a milestone, add to that script in the copy. Commit it on the copy's `main` and push that before the run.
- When someone forgets the PATH, the real `gh` finds no repository on GitHub in the copy and fails, and git there pushes to folders only. What would still get through is a `gh` command that doesn't take the repository from the folder: one that names it, as those for [private findings](../working-rules/private-findings.md) do, one that needs none, such as `gh gist`, or any while `GH_REPO` is set.

## 3. Run it

- Whoever follows the changed text isn't told what is tested: hand the run on as [Handing work on](../working-rules/SKILL.md#handing-work-on) says.
- The agent's own worktree starts from `origin/main` and holds main's copies, so tell it to read the skill, AGENTS.md, `docs/` and `.agents/project/` from the pull request's worktree, and to run the skill's scripts by their path there.
  - Only when the pull request also changes the project's own scripts, which run inside the agent's own worktree, start the work from the pull request's branch.
  - For an audit skill, the worktrees are made at the pull request's commit, as [step 1](../audit/SKILL.md#1-prepare) of `audit` says.
  - Tell the agent nothing else the changed text should tell it.
- Check that every command runs as written, the agent opens the documents the change points at and follows each changed step, and its report names no step that was unclear or failed.

## 4. Post the result

Post it as a comment on the pull request, once that is open. Name there the commit that was tried, and each change that the run didn't use. Each remark of the agent ends in one of three places: fixed in the pull request, in an issue, or answered in that comment with the reason why it needs neither. For one about an item that [the change breaks](../criteria/SKILL.md#a-change-that-breaks-an-item) or a rule that it loosens, neither an issue nor a reason is enough: it is fixed, or becomes a question for the maintainer. What is [private or in doubt](../working-rules/private-findings.md) goes in none of them: the comment gives only the number of such findings.

What changes after the result is tried again only when it changes a step that an agent follows or what a script does. Otherwise a line in that comment says what changed and why it needs no trial.
