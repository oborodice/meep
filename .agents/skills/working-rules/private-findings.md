# Private findings

What holds in one project only stands in `.agents/project/working-rules.md` in the root of that project: read it too if it exists.

Issues, pull requests and commits here are public before a fix reaches anyone. A finding is private when a stranger could do great harm with it, over the network and without special access, to a running copy of the app or to what its users install, on any released version or on `main`. Examples:

- reading, changing or deleting what someone keeps in the app
- locking its owner out
- changing the code that is distributed

Every other finding is public, security included, and so is one that is already public here in full, in `docs/`, a code comment or an issue. So is a flaw that only a branch not merged yet would bring in, since nobody runs it: first see that neither `main` nor a released version has it.

When in doubt, don't publish the finding, and don't quietly keep it either: name the doubt in your report, and the maintainer decides.

A finding that is private or in doubt goes only in your report and in a draft advisory, which strangers can't see. Write it by the [template](records.md#templates) for these drafts, unless a skill gives your report a form of its own, as text that stands on its own, in the [language](records.md#language) of issues: what is wrong, where, what someone could do with it, how you checked it, and a proposal. Where the rest of the report is in another language, explain the finding there in a line or two.

Leave the finding out of issues, comments, pull requests, audit records, commits and branch names, and don't open a public issue that hints at it. This holds for whatever is about it: a suspicion you couldn't prove, a check for a person, an item left unchecked.

Only the agent that talks with the maintainer makes the draft, one for each finding that holds up: in an audit once it is checked, otherwise when the report arrives. The audit of one viewpoint, the check of a finding and a review make none in any case: they only report, so that no finding gets two drafts.

The first command below lists the advisories that exist, in case one that is neither published nor closed holds the finding already: then make no second draft, and give in the report its address and what is new, which the maintainer adds. When a published one holds it and the flaw is back after its fix, make a draft, and name the published one in the report.

Without admin rights, the list leaves drafts out without an error: unless you know that you have them, say in the report that a draft may exist all the same.

The second command makes a draft. Write `<owner>/<name>` of the repository out in both, since `gh` may take another one by itself:

```console
$ gh api --paginate repos/<owner>/<name>/security-advisories --jq '.[] | [.state, .html_url, .summary] | @tsv'
$ gh api repos/<owner>/<name>/security-advisories -f summary='<what goes wrong, in one line>' -F description=@<file with the text> -f severity=<high, medium or low> -f 'vulnerabilities[][package][ecosystem]=other' --jq '.state, .html_url'
```

It prints `draft` and the address, which goes in the report in place of the text; if it prints another state, begin the report with that. Where you can't make the draft, such as without admin rights, the text stays in the report, ready to paste. What follows is the maintainer's to decide: to keep the draft, close it, have it opened as an issue or have it fixed.
