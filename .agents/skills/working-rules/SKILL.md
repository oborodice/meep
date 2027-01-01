---
name: working-rules
description: The rules that an agent's work follows whichever skill it uses, such as how to divide changes into commits and pull requests, and what goes in commit messages, pull requests, issues, comments and reports, in which language, and which security findings stay out of all that is public. For agents and the other skills to read, not for a person to start. Use before fixing a mistake, before writing any of these, or before starting another agent, unless another skill has already led you to the page you need.
user-invocable: false
---

# Working rules

Only agents and the other skills read this page: a person starts one of those skills instead, such as [work-issue](../work-issue/SKILL.md) or [review-pr](../review-pr/SKILL.md).

The pages that several skills share. The skills link to them, and an agent that works without one starts here:

- [Commits, pull requests and issues](records.md): where else to look for a mistake, how to divide the work, what to write in each, and in which language.
- [Private findings](private-findings.md): which security flaws, suspected ones too, stay out of everything public, and where they go instead.
- [Where rules go](where-rules-go.md): where a rule stands so that whoever writes, reviews and audits reads it, how an item of the criteria is written, and where the files of the skills go.

## Handing work on

Some steps need a reader of their own: eyes that didn't write the change or find the problem, or each part read by itself. The skill says which steps, gives a brief for each reader, and comes first where it says otherwise. Where it names a reviewer, a specialist or a checking agent, it means whoever takes the brief.

- **Start a new agent with each brief**, all at the same time, also in a later round. Pass the brief on word for word, and add only what the skill allows: above all not what you think or what others found.
- **Where you can't start any, follow each brief yourself**, one after the other. Write down what you found in each part before you begin the next. You know too much, so say who did it where the result goes: for a change that you wrote, "Checked" in the body of the pull request says that its author checked it; an audit's record and issues say that whoever found the problems checked them. A trial whose reader must not know what is tested, such as a [smoke test](../smoke-test/SKILL.md), can't go this way: leave it undone, and say so.
- Wait for every report, and change nothing meanwhile in what is read, such as the worktree. A part whose agent fails, or ends without a full report, isn't done: hand it on once more, then treat it as where you can't start any.
- What a step sends back to an agent that can't be reached anymore goes to a new one, with the same brief and the report.
