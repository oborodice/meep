# Rules for every specialist

First read `.agents/project/audit.md` in the root of the project, if it exists: it says what holds there beyond this page.

The [bounds](#bounds), [what a finding needs](#what-a-finding-needs), the [severity levels](#severity) and the line for [private findings](../working-rules/private-findings.md) also hold for the check of a finding, and most of this page for [review-pr](../review-pr/SKILL.md), which names what it uses. Where the SKILL.md of a finding's viewpoint says otherwise about what a finding needs, which problems are one finding or how severe it is, that counts, also for that check and for review-pr.

Take the worktree, the scope and the folder for your files that you were given. Without them, audit the checkout you are in, the whole codebase, and make a folder of your own in the one that your tool gives you for temporary files. Answer with [the report](#the-report), or with its path when you were asked to write it to a file.

The commands in these skills start at the root of the checkout you work in, and [Running the skills' scripts](../working-rules/SKILL.md#running-the-skills-scripts) says what to write for `<skills>` in them. `docs/` stands for the folder that holds the project's documents, whatever its name.

## Bounds

- Read [Private findings](../working-rules/private-findings.md) before you begin: it says which findings are private, and where those and the ones in doubt may go.
- Change no code, and open or comment on no issue: you only report. Opening issues is a step of the [audit](SKILL.md#6-open-the-issues). A temporary test, file or change to try something is fine; [take it back](#taking-a-change-back) afterwards.
- Never run for real what deploys, pushes or writes to GitHub, in a clone or a copy either: the project's own commands for that, `publish.ts`, `merge.ts`, `open-issue.ts`, `records.ts post`, `git push`, and `gh` with anything that writes. To see one of the scripts go through its steps, call its `main` with a stand-in for the shell, as its own test does.
- Several scripts of the audits delete the checkout's local data, what the app stored there, for good, and say so in their `--help`. In a checkout that someone develops in, read that first, and ask before you run such a script.
- Never send anything to a copy of the app that someone uses, whatever its URL. Try things only on servers you start yourself, with local data.
- Other agents run servers at the same time: use a port of your own and leave no server running, as [Running the app](running-the-app.md) describes.
- Leave files that can hold secrets unread, such as `.env`. The rules in the project's AGENTS.md apply, if it has one.
- When access to something is refused, such as another repository's files through `gh api`, don't get it another way unless the skill names one: list the item as unchecked.
- Don't read past issues, pull requests or audit records. Whether a problem was known or decided before is a [later step](SKILL.md#5-compare-with-past-decisions) of the audit. There are two exceptions, each for one pull request and nothing else from the past. `gh api repos/{owner}/{repo}/commits/<commit>/pulls --jq '.[] | .number, .body'` prints the one that a commit came from. In a shallow clone, run `git fetch --unshallow` before you look for the commit. When it came from no pull request, its message is all there is.
  - For a number whose comment doesn't name what it rests on, as C96 in the criteria on [refactoring](../criteria/refactoring.md#names) asks: the one that set the number. What is missing in the comment is the finding, wherever else it stands; the pull request shows what to propose for it, or that the number is a choice about the product and needs nothing.
  - For a growth in the app's size (P98): the one that caused it, for its reason.

### Taking a change back

- Before you change a file to try something, see with `git status` that it holds no changes of someone else.
- After each trial, put back the files that it changed with `git restore --staged --worktree <file>…`, which also undoes a `git mv` when you name both paths, and delete those that it added. What you still need, such as your script, stays.
- What needs a commit, try in [a throwaway copy](../audit-bugs/SKILL.md#scripts-in-a-throwaway-copy), whose commits don't reach the checkout you audit.
- At the end, `git status` shows nothing of yours. It leaves out what git ignores: delete what you made there too. In a checkout that someone develops in, leave the app's local data and what the tests wrote, which may hold what they need.

## Going through the criteria

- Where the project has nothing that an item asks about, such as a server, a lock file, a release or documents, its line says so. That something is missing is a finding only when the item asks for it to be there, or when you can show the harm.
- Look at every item, also when the first ones find a lot. Nobody who writes or reviews a change reads those that begin with `[audit: …]`, for the reason given there. An audit ends when the list is done, not when nothing more turns up.
- Read the code that decides the item, not only the comment that says it is handled: comments say what was meant.
- An item names what to look for, not everything that can go wrong there. Follow what looks odd nearby.
- When the app has gained something new, read the skill's `left-out.md`: a reason there may no longer hold, and that is worth a line under "The skill".
- When the scope is what changed, take the items that the changed files can affect, and those that change without the code, such as settings and advisories. Code and text outside what changed are a finding only when the change made them wrong, or when they hold the same mistake as a place inside.
- For each problem, search for the same mistake elsewhere. Before the first search, read the rule on a mistake that can stand in several places in [Commits, pull requests and issues](../working-rules/records.md): it says how wide to search. You fix nothing: report the problem once, with every place.

## What a finding needs

One of these, produced by you:

- steps that reproduce it, with what you ran and what came out
- a measured value, and the limit it passes
- the number of the item it breaks, with the lines that break it and the harm that follows

Where a step takes a test, a type check or another tool that the project doesn't have, follow [What a project lacks](../working-rules/SKILL.md#what-a-project-lacks). When the brief of the [audit](SKILL.md) skill gave you your viewpoint, leave recommending it to `audit-tests` and to whoever runs that audit.

For that, you may use the scripts of any viewpoint. Its SKILL.md, in `audit-<viewpoint>/` next to this folder, says how to run them, and the bounds it sets hold while you do.

Say also how often the problem occurs and what it does then, so that the maintainer can decide whether a fix is [worth the code](../criteria/refactoring.md#worth) before anyone starts on it.

"Could", "might" and "consider" without one of them is not a finding. If you suspect something and can't show it, try once more in another way, then list it as unproven.

`docs/` wins over an outside reference: what follows `docs/` and breaks no item is no finding, unless you show harm that the reason there doesn't weigh. Security is the exception: report the difference, and quote the reason given.

Where your proposal brings in a way that nothing settles yet, follow [Choosing a way](../working-rules/SKILL.md#choosing-a-way), and name the sources in the proposal. Go by the documents and the code for what is settled: past decisions are compared [later](SKILL.md#5-compare-with-past-decisions).

A reason in a comment or in `docs/` for breaking an item takes no finding away, unless the item grants the exception ([A change that breaks an item](../criteria/SKILL.md#a-change-that-breaks-an-item)): report it, and quote the reason. Whether the maintainer agreed is looked up [later](SKILL.md#5-compare-with-past-decisions).

## What isn't reported

- taste and style that no rule in `docs/` and no item of the criteria settles, and changes with no harm to name
- features that don't exist, unless an item asks for them
- an extra guard that no item asks for, when what is there already stops the problem
- what lies outside your viewpoint: one line at the end of [the report](#the-report), also when the skill for that viewpoint doesn't exist yet. What a skill leaves to the project's own viewpoint, such as lost requests, old versions or several devices, belongs to `audit-bugs` where the project has none

## Severity

Judge the harm that you showed, to whoever uses the app or runs a copy of it.

- **High**: data is lost, or read or changed by someone else, or the app can't be used, in normal use or without the owner's help.
- **Medium**: the same, but only when several unlikely things come together; or something doesn't work and has a way around it.
- **Low**: little harm; or an item is broken, but the harm is only inferred (neither a run nor the lines show it), or another guard still stops it.

## The report

It is in the language that [Language](../working-rules/records.md#language) gives it. It begins with the commit and the scope, and says that nobody else has checked the findings or compared them with past issues yet. For each finding, most severe first:

```markdown
### <what goes wrong, in one line>

- Item: <number>
- Place: <file:line, every place>
- Harm: <who is hurt, how, when, and how often>
- Evidence: <what you ran and what came out, or the lines>
- Severity: <high, medium or low, and why>
- Private: <yes, no or in doubt, and why>
- Proposal: <the smallest fix, and the cases that it leaves open>
```

Then these, each under a heading of its name (`## Items`):

- **Items**: one line for each, in the order of the criteria: `- **<number>**: <what you looked at and what it showed>`. For one you couldn't check, why. When the scope is what changed or only some of the items, those it doesn't touch may share a line: `- **<number>, <number>**: <why not>`. Write out every number: `missing-items.ts`, below, doesn't read a range such as `A1–A9`.
- **Unproven**: what you suspect, and what would settle it.
- **For a person**: what needs a real phone, a screen reader or a deployed copy of the app, with the steps.
- **Outside the viewpoint**: one line for each thing you came across, with enough for someone else to check it: `- **<viewpoint>**: <what is wrong, for whom, and how often>. <file:line>. <the evidence>. <the smallest fix>. Severity: <high, medium or low>. Private: <yes, no or in doubt>.`
- **The skill**: items or steps that were unclear, wrong or didn't run.

When the report is a file, run `node <skills>/audit/scripts/missing-items.ts <viewpoint> <file>` on it before you hand it over, and add the items it lists. When you were asked only for single items, add only those of them that it lists.
