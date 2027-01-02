---
name: criteria
description: The detailed rules that code, tests and documents are held to, sorted by viewpoint, as the skills that write, review and audit changes read them. Those skills say how to pick the rules, so start with the one that fits the task. Use this one only to write a change without any of them, or to change the rules themselves. For agents and the other skills to read, not for a person to start.
user-invocable: false
---

# The criteria

Only agents and the other skills read this page: a person starts [work-issue](../work-issue/SKILL.md) to have a change written, [review-pr](../review-pr/SKILL.md) to have one reviewed, or [audit](../audit/SKILL.md) to have the whole codebase checked.

The rules that whoever writes a change, reviews it or audits the codebase reads, as numbered items. Each viewpoint, such as security or tests, has up to three files of the same name:

- in this folder: what holds in any project
- in [stack/](stack/): what holds in a project that uses the tools named there
- in the project's own `.agents/project/criteria/`, when it has one: what holds only there, which can be a whole viewpoint that the other two folders lack

An item can have a part in each of them, so don't read one file alone: a script puts them together.

- Before you add or change a rule, read [Where rules go](../working-rules/where-rules-go.md).
- Before you write a change, [step 4 of work-issue](../work-issue/SKILL.md#4-implement-and-test) says how to pick the items that concern it.
- [review-pr](../review-pr/SKILL.md) says it for a review, and each audit skill names the items that it goes through.

## A change that breaks an item

What a change adds or makes worse keeps the criteria. Where it breaks an item, its author fixes that. Only when the item can't reasonably be kept there, they ask the maintainer instead, in a [question](../work-issue/SKILL.md#questions) that names the item and the place.

Two things alone settle a broken item without a fix: an exception that the item itself grants, or the maintainer's agreement for that place. Approving or merging a pull request is no such agreement to what they weren't told of. The author's own reason doesn't, such as "not worth it" or "to keep the change small", wherever it stands: in the pull request, an issue, a comment in the code or a document. This holds alike for whoever writes, reviews, audits or presents a change.

It isn't about these:

- What was there before, and the change doesn't make worse: nobody asks about it for each change, since the audits find it.
- A finding that breaks no item: it may stay unfixed, with the reason.
- What the project lacks altogether, such as tests: [What a project lacks](../working-rules/SKILL.md#what-a-project-lacks) says what to do instead.
