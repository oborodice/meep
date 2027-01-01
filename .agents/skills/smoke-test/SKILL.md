---
name: smoke-test
description: Find out whether a pull request that changes how agents work, such as a skill, the criteria, AGENTS.md or a step that every change follows, has to be tried out, and try it with agents that don't know what is tested. Use when you have made such a change, before you ask the maintainer to review it, before merging one whose pull request lacks the result, and when asked for a smoke test. Not for testing the app or its code.
argument-hint: "<pr or branch>"
---

# Smoke-test how agents work

A review shows whether the text of a skill or a rule holds together, not whether it leads an agent to good work. So whoever makes a change that is mainly about how agents work tries it before asking the maintainer to review it, and puts the result on the pull request. Whoever merges it sees that the result is there, and tries only what is missing. A change that the result names as unused doesn't count as missing: whoever presents the pull request tells the maintainer about it, and it is tried only when they ask. What is said here of `docs/` holds for the project's documents wherever they are, and [In Meep](#in-meep) gives what this project adds.

## 1. See whether it needs one

A pull request needs a smoke test when it mainly changes one of these:

- a skill or its scripts, this one included; the [criteria](../criteria/SKILL.md) only when more changes than a new or reworded item
- AGENTS.md
- a rule or step in `docs/` that agents follow whatever the issue is about, such as how to run the checks

Other changes to `docs/` need none: what the app does, a fact about the code, or a rule or step for only one part of the app or one kind of code. A pull request that changes only the project's own scripts, which belong to no skill, needs none either when they have tests of their own, since the steps that call them stay the same.

## 2. Choose the way

Go by what changed:

- For an audit skill or the criteria, run [`audit`](../audit/SKILL.md) with `dry-run` on a viewpoint that passes through the changed text. When only a script and the lines that describe it changed, running that script on the real app or code is enough.
- For [`review-pr`](../review-pr/SKILL.md), run it on a change with mistakes put in on purpose, some against the headings of the criteria that hold for every change and some that only an item under another names, and on one without. Its own worktree holds the reviewed change, not `origin/main`; the rest of [step 3](#3-run-it) applies as it stands.
- For [`merge-pr`](../merge-pr/SKILL.md), [`work-milestone`](../work-milestone/SKILL.md), this skill, or a rule on the session that talks with the maintainer, such as who writes a change, when work starts or what approves a merge, give new sessions the situations that the rule is about, one message of the maintainer's at a time, in one of two ways:
  - On paper: the session only answers what it would do and where it would wait. No command runs, so check its answers.
  - In a [throwaway copy](../audit-bugs/SKILL.md#scripts-in-a-throwaway-copy) made from the pull request's worktree, with a stand-in for `gh`: the session can go on without reaching GitHub, even through `publish.ts`, which there pushes to a local folder. A change to merge-pr's script needs this way. The copy's `main` is the pull request's commit, so the session reads everything in the copy.
- For anything else, run [`work-issue`](../work-issue/SKILL.md) once as new work on a small open issue whose work uses what changed, not only the step around it, then as a follow-up on the pull request it opens. Only the maintainer names a real issue for this. When they haven't, don't wait: make up a small one, and run it in a throwaway copy with a stand-in for `gh`, as above. Write the follow-up's feedback yourself.

## 3. Run it

- Whoever follows the changed text isn't told what is tested: hand the run on as [Handing work on](../working-rules/SKILL.md#handing-work-on) says.
- The agent's own worktree starts from `origin/main` and holds main's copies, so tell it to read the skill, AGENTS.md and `docs/` from the pull request's worktree, and to run the skill's scripts by their path there. Only when the pull request also changes the project's own scripts, which run inside the agent's own worktree, start the work from the pull request's branch. For an audit skill, the worktrees are made at the pull request's commit, as [step 1](../audit/SKILL.md#1-prepare) of `audit` says. Tell the agent nothing else the changed text should tell it.
- Check that every command runs as written, the agent opens the documents the change points at and follows each changed step, and its report names no step that was unclear or failed.

## 4. Post the result

Post it as a comment on the pull request, once that is open, and name there each change that the run didn't use. Each remark of the agent ends in one of three places: fixed in the pull request, in an issue, or answered in that comment with the reason why it needs neither. What is [private or in doubt](../working-rules/private-findings.md) goes in none of them: the comment gives only the number of such findings.

## In Meep

- Rules in `docs/` for only one part of the app or one kind of code are, for example, those on touch sizes or on redrawing the icons.
- The project's own scripts are those in the repository's `scripts/`, and they have tests of their own.
