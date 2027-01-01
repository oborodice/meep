# Rules for every specialist

The [bounds](#bounds), [what a finding needs](#what-a-finding-needs), the [severity levels](#severity) and the line for [private findings](#private-findings) also hold for the agents that check findings, and most of this page for [review-pr](../review-pr/SKILL.md), which names what it uses. Where the SKILL.md of a finding's viewpoint says otherwise about what a finding needs, which problems are one finding or how severe it is, that counts, also for the agent that checks the finding and for review-pr.

When a person started the specialist directly, audit the checkout you are in and report to them, in the language that [Language](../working-rules/records.md#language) gives it. Nobody has checked the findings then; say so.

## Bounds

- Change no code, and open or comment on no issue: you report, the [entry](SKILL.md) does the rest. A temporary test, file or change to try something is fine; [take it back](#taking-a-change-back) afterwards.
- Never run for real what deploys, pushes or writes to GitHub, in a clone or a copy either: `deploy.ts` and `update.ts` (`npm run deploy`, `npm run update`), `publish.ts`, `merge.ts`, `open-issue.ts`, `records.ts post`, `git push`, and `gh` with anything that writes. To see one of the scripts go through its steps, call its `main` with `fakeShell` (`scripts/test/fake-shell.ts`), as its own test does. `rehearse.ts` of [audit-operations](../audit-operations/SKILL.md#the-scripts) tries a deploy or an update without an account.
- Several scripts of the audits delete the checkout's local data, `.cloudflare/state/`, for good, and say so in their `--help`. In a checkout that someone develops in, read that first, and ask before you run such a script.
- Never send anything to a Meep that someone uses, whatever its URL. Try things only on servers you start yourself, with local data.
- Other agents run servers at the same time: use a port of your own and leave no server running, as [Running the app](running-the-app.md) describes.
- [Secrets](../../../AGENTS.md#secrets) and the [hard rules](../../../AGENTS.md#hard-rules) apply.
- When access to something is refused, such as another repository's files through `gh api`, don't get it another way unless the skill names one: list the item as unchecked.
- Don't read past issues, pull requests or audit records. If a problem was known or decided before, the entry finds out. There are two exceptions, each for one pull request and nothing else from the past. `gh api repos/{owner}/{repo}/commits/<commit>/pulls --jq '.[] | .number, .body'` prints the one that a commit came from. In a shallow clone, run `git fetch --unshallow` before you look for the commit. When it came from no pull request, its message is all there is.
  - For a number whose comment doesn't name what it rests on, as [Comments](../../../docs/CODE.md#comments) asks: the one that set the number. What is missing in the comment is the finding, wherever else it stands; the pull request shows what to propose for it, or that the number is a choice about the product and needs nothing.
  - For a growth in the app's size (P98): the one that caused it, for its reason.

### Taking a change back

- Before you change a file to try something, see with `git status` that it holds no changes of someone else.
- After each trial, put back the files that it changed with `git restore --staged --worktree <file>…`, which also undoes a `git mv` when you name both paths, and delete those that it added. What you still need, such as your script, stays.
- What needs a commit, try in [a throwaway copy](../audit-bugs/SKILL.md#scripts-in-a-throwaway-copy), whose commits don't reach the checkout you audit.
- At the end, `git status` shows nothing of yours. It leaves out what git ignores: delete an `app.config.local.ts` that you made, `.vitest/` and `.cloudflare/` too. In a checkout that someone develops in, leave `.vitest/` and `.cloudflare/state/`, which may hold what they need.

## Going through the criteria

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

For that, you may use the scripts of any viewpoint. Its SKILL.md, in `audit-<viewpoint>/` next to this folder, says how to run them, and the bounds it sets hold while you do.

Say also how often the problem occurs and what it does then, so that the maintainer can decide whether a fix is [worth the code](../criteria/refactoring.md#worth) before anyone starts on it.

"Could", "might" and "consider" without one of them is not a finding. If you suspect something and can't show it, try once more in another way, then list it as unproven.

`docs/` wins over an outside reference: what follows `docs/` is no finding, unless you show harm that the reason there doesn't weigh. Security is the exception: report the difference, and quote the reason given.

## What isn't reported

- taste and style that no rule in `docs/` and no item of the criteria settles, and changes with no harm to name
- features that don't exist, unless an item asks for them
- an extra guard that no item asks for, when what is there already stops the problem
- what lies outside your viewpoint: one line at the end of [the report](#the-report), also when the skill for that viewpoint doesn't exist yet

## Severity

Judge the harm that you showed, to the one person who uses a Meep or to those who self-host it.

- **High**: data is lost, or read or changed by someone else, or the app can't be used, in normal use or without the owner's help.
- **Medium**: the same, but only when several unlikely things come together; or something doesn't work and has a way around it.
- **Low**: little harm; or an item is broken, but the harm is only inferred (neither a run nor the lines show it), or another guard still stops it.

## Private findings

Issues, pull requests and commits here are public before a fix reaches anyone. A finding is private when a stranger could do great harm with it, over the network and without special access, to a running Meep or to what self-hosters install, on any released version or on `main`. Examples:

- reading, changing or deleting memos or images
- locking the owner out
- changing the code that is distributed

Every other finding is public, security included, and so is one that is already public here in full, in `docs/`, a code comment or an issue. So is a flaw that only a branch not merged yet would bring in, since nobody runs it: first see that neither `main` nor a released version has it.

When in doubt, don't publish the finding, and don't quietly keep it either: name the doubt in your report, and the maintainer decides.

A finding that is private or in doubt goes only in your report and in a draft advisory, which strangers can't see. Write it as text that stands on its own, in the [language](../working-rules/records.md#language) of issues: what is wrong, where, what someone could do with it, how you checked it, and a proposal. Where the rest of the report is in another language, explain the finding there in a line or two. Leave the finding out of issues, comments, pull requests, audit records, commits and branch names, and don't open a public issue that hints at it. This holds for whatever is about it: a suspicion you couldn't prove, a check for a person, an item left unchecked.

Only the agent that talks with the maintainer makes the draft, one for each finding that holds up: in an audit once it is checked, otherwise when the report arrives. Specialists, checking agents and reviewers only report, also when a person started them, so that no finding gets two drafts. The first command lists the advisories that exist, in case one holds the finding already; the second makes a draft:

```console
$ gh api --paginate repos/oborodice/meep/security-advisories --jq '.[] | [.state, .html_url, .summary] | @tsv'
$ gh api repos/oborodice/meep/security-advisories -f summary='<what goes wrong, in one line>' -F description=@<file with the text> -f severity=<high, medium or low> -f 'vulnerabilities[][package][ecosystem]=other' --jq '.state, .html_url'
```

It prints `draft` and the address, which goes in the report in place of the text; if it prints another state, begin the report with that. Where you can't make the draft, such as without admin rights, the text stays in the report, ready to paste. [What follows](../../../docs/MAINTAINING.md#fixing-a-severe-security-flaw) is the maintainer's to decide.

## The report

For each finding, most severe first:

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

- **Items**: one line for each, in the order of the criteria: `- **<number>**: <what you looked at and what it showed>`. For one you couldn't check, why. When the scope is what changed or only some of the items, those it doesn't touch may share a line: `- **<number>, <number>**: <why not>`.
- **Unproven**: what you suspect, and what would settle it.
- **For a person**: what needs a real phone, a screen reader or a deployed Meep, with the steps.
- **Outside the viewpoint**: one line for each thing you came across, with enough for someone else to check it: `- **<viewpoint>**: <what is wrong, for whom, and how often>. <file:line>. <the evidence>. <the smallest fix>. Severity: <high, medium or low>. Private: <yes, no or in doubt>.`
- **The skill**: items or steps that were unclear, wrong or didn't run.

When the report is a file, run `node .claude/skills/audit/scripts/missing-items.ts <viewpoint> <file>` on it before you hand it over, and add the items it lists.
