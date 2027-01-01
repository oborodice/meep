# Reviewing a change

What the author of a change checks before opening a pull request is in [step 5](../.agents/skills/work-issue/SKILL.md#5-review) of the `work-issue` skill, and how eyes that didn't write it review it in the [`review-pr`](../.agents/skills/review-pr/SKILL.md) skill. Here stands what a change to how agents work needs besides.

## Smoke-testing how agents work

A pull request needs a smoke test when it mainly changes how agents work:

- the [`work-issue`](../.agents/skills/work-issue/SKILL.md) skill or its scripts, the [`review-pr`](../.agents/skills/review-pr/SKILL.md) skill or its scripts, the [`merge-pr`](../.agents/skills/merge-pr/SKILL.md) skill or its scripts, the [`work-milestone`](../.agents/skills/work-milestone/SKILL.md) skill, the [`working-rules`](../.agents/skills/working-rules/SKILL.md) skill, an [`audit`](../.agents/skills/audit/SKILL.md) skill or its scripts, the [criteria](../.agents/skills/criteria/SKILL.md) when more changes than a new or reworded item, or AGENTS.md
- a rule or step in `docs/` that agents follow whatever the issue is about, such as how to run the checks

Other changes to `docs/` need none: what the app does, a fact about the code, or a rule or step for only one part of the app or one kind of code, such as touch sizes or redrawing the icons. A pull request that changes only the repository's `scripts/` needs none either: those scripts have tests of their own, and the steps that call them stay the same.

Before merging, the maintainer, or an agent session working with them, tries the change:

- For an audit skill or the criteria, run `audit` with `dry-run` on a viewpoint that passes through the changed text. When only a script and the lines that describe it changed, running that script on the real app or code is enough.
- For review-pr, run it on a change with mistakes put in on purpose, some against the headings of the criteria that hold for every change and some that only an item under another names, and on one without. Its own worktree holds the reviewed change, not `origin/main`; the rest below applies as it stands.
- For merge-pr, work-milestone, or a rule on the session that talks with the maintainer, such as who writes a change, when work starts or what approves a merge, give new sessions the situations that the rule is about, one message of the maintainer's at a time, in one of two ways:
  - On paper: the session only answers what it would do and where it would wait. No command runs, so check its answers.
  - In a [throwaway copy](../.agents/skills/audit-bugs/SKILL.md#scripts-in-a-throwaway-copy) made from the pull request's worktree, with a stand-in for `gh`: the session can go on without reaching GitHub, even through `publish.ts`, which there pushes to a local folder. A change to merge-pr's script needs this way. The copy's `main` is the pull request's commit, so the session reads everything in the copy.
- For anything else, run work-issue once as new work on a small open issue whose work uses what changed, not only the step around it, then as a follow-up on the pull request it opens. Asking for a smoke test doesn't choose the issue: the session proposes one and waits for the maintainer to name it. The session may write the follow-up's feedback itself.

In each:

- Whoever follows the changed text isn't told what is tested: hand the run on as [Handing work on](../.agents/skills/working-rules/SKILL.md#handing-work-on) says.
- The agent's own worktree starts from `origin/main` and holds main's copies, so tell it to read the skill, AGENTS.md and `docs/` from the pull request's worktree, and to run the skill's scripts by their path there. Only when the pull request also changes the repository's `scripts/`, which run inside the agent's own worktree, start the work from the pull request's branch. For an audit skill, the worktrees are made at the pull request's commit, as [step 1](../.agents/skills/audit/SKILL.md#1-prepare) says. Tell the agent nothing else the changed text should tell it.
- Check that every command runs as written, the agent opens the documents the change points at and follows each changed step, and its report names no step that was unclear or failed.
- Post the result as a comment on the pull request, and name there each change that the run didn't use. Each remark of the agent ends in one of three places: fixed in the pull request, in an issue, or answered in that comment with the reason why it needs neither. What is [private or in doubt](../.agents/skills/working-rules/private-findings.md) goes in none of them: the comment gives only the number of such findings.
