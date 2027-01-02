# Commits, pull requests and issues

How an agent divides its work into commits, pull requests and issues, what it writes in them, by which [template](#templates) and in which [language](#language) it writes.

What holds in one project only stands in `.agents/project/working-rules.md` in the root of that project: read it too if it exists.

- One meaning per commit. Every commit passes the project's type check, lint and format check, which the scripts of [work-issue](../work-issue/SKILL.md) run as `npm run check`, `npm run lint` and `npm run format:check`, as far as the project [has them](SKILL.md#what-a-project-lacks); the tests pass for the pull request as a whole.
- Formatting-only changes go in their own commit. Tests of different levels (unit, integration) or features go in separate commits; a commit that adds a tool carries one test that shows its setup works.
- A bug found by a test is fixed in its own commit, together with the test that shows it.
- Before fixing a mistake that can stand in several places, say in one sentence what goes wrong, as widely as it holds.
  - To get there, go through the details of the reported case, such as where it was seen, what was in use and what was damaged. Leave out each one without which something still goes wrong, even if less badly.
  - Then search for every place that the sentence fits, and fix them in the same pull request, or open an issue for those that would outgrow it or need a decision of their own. Under "Checked", the body of the pull request gives the sentence and the places looked at, with the reason for each that stays as it is because a fix there isn't [worth the code](../criteria/refactoring.md#worth).
  - A typo or a wrong value in one place needs none of this.
- Commit messages are one subject line that says what changed, with only attribution lines after it. They stand on their own: point only at files in the repository.
- One purpose per pull request. Once merged it is complete by itself, with its tests and documents. A refactoring goes in a pull request of its own, before the change that needs it; for a small cleanup nearby, or the same mistake fixed elsewhere, a commit of its own is enough. Small issues share a pull request when they touch the same place and one decision settles them all.
- The larger the diff, the less thoroughly it gets reviewed: when a pull request grows large, the parts that are useful alone, such as moved code or a script, go in pull requests of their own that come first.
- A pull request gets one label by the rule for issues below. It goes by all that the pull request changes, not by the labels of the issues that it closes. One by a person or by Dependabot may go without.
- An issue holds work not done yet, standing on its own: what is wrong, where, how often it occurs and what it does then, how it was found, and a proposal, under the headings of its [template](#templates).
  - Before it proposes a way that nothing settles yet, follow [Choosing a way](SKILL.md#choosing-a-way).
  - It has one label, the first that fits: `documentation` for a change only to documents (README, SECURITY.md, `docs/`, AGENTS.md, the text of the skills and the criteria), `bug` for something broken, `enhancement` for anything else.
  - An agent opens it with `node <skills>/working-rules/scripts/open-issue.ts --label <label> <body-file> '<title>'`.
  - The record of an audit is the exception: a closed issue without a label or a template, which the audit's own script makes.
- Before opening an issue, look for the problem among the issues, closed ones too, and the open pull requests, with `node <skills>/working-rules/scripts/find-issues.ts '<word>' '<word>'…`, not with GitHub's search. It finds those that hold any of the words, and `--help` says how to choose them.
  - When an open issue or pull request already covers the problem, comment there with what you found (`gh api repos/{owner}/{repo}/issues/<number>/comments -F body=@<file> --jq .html_url`) instead of opening another, or only link it when it already says everything. Open none either for what an issue closed as not planned decided, unless its reason no longer holds. When the problem was fixed and closed but is back, open a new issue that names the old one.
  - An issue titled `Audit record: <date>` is the record of an audit. It only lists what was found then, and decides nothing: go by the issues that it names.
  - An audit goes by [its own table](../audit/SKILL.md#5-compare-with-past-decisions) instead.
- One problem per issue: what can be fixed separately gets its own. Very small findings in the same place may share one, as a checklist, when a single pull request will fix them all. When the work is clearly too large for one pull request, write an issue for each part and a parent issue that lists them.
- An issue comment holds what a later reader of the issue needs: decisions, measurements, surprises, and what was deferred.
- An issue or a comment that an agent writes ends with the same attribution lines as the body of a pull request.

## Templates

A pull request, an issue and the draft of a security advisory each follow a template: the project's own where it has one that fits, otherwise the skill's.

| What you write               | The project's own                                                                                                                     | The skill's                                            |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Pull request                 | `pull_request_template.md` or `.txt`, or one of several in a folder `PULL_REQUEST_TEMPLATE/`, each in `.github/`, the root or `docs/` | [pull-request.md](templates/pull-request.md)           |
| Issue with the label `bug`   | the one for bugs in `.github/ISSUE_TEMPLATE/`, or else an `issue_template.md` in `.github/`, the root or `docs/`                      | [bug.md](templates/bug.md)                             |
| Any other issue              | the one for proposals in the same places                                                                                              | [proposal.md](templates/proposal.md)                   |
| Draft of a security advisory | `VULNERABILITY_REPORT.yml` or `.yaml` in `.github/`                                                                                   | [security-advisory.md](templates/security-advisory.md) |

GitHub takes the names of the Markdown ones in capitals or small letters.

- **A YAML file is a form for GitHub's page.** Write the `label` of each field as a heading, `## <label>`, in the order of the form, and under it what the field's `description` asks for. Blocks of the type `markdown` are no fields.
- **A heading with nothing to say under it is left out**, unless the form has `required: true` there or the skill's template says "Required": then say why there is nothing. In a pull request every heading stays, with "Nothing" or "None" under it.
- **In an issue or a draft**, what the rules and skills ask for beyond the headings goes under the one on what goes wrong, which is the first in the skill's templates: where in the code it is, how often it occurs, what it does then, how it was found and checked, and whatever else an audit adds. The proposal goes under the one on the fix or the change. Where a heading asks for the release and you looked at another commit, give that commit.
- **In a pull request**, what a skill puts under a heading that the project's template lacks goes under the template's heading for the same thing. Without one, add the skill's heading at the end.
- **A parent issue, and one that is a checklist, follow the template for proposals**, whatever their label: what the parts have in common stands under the heading on the trouble, and the list under the one on the change. Each item of a checklist says by itself what is wrong, where, and what to do.

## Language

- What stays is in English: commit messages, pull requests, issues, the comments on both, documents, code comments, messages in the code and test names. The exceptions are the kinds of text for which the project's AGENTS.md, under "Language", says or links to something else.
- What an agent tells a person directly, such as an answer or a report, is in the language in which that person wrote to it, or in English when nothing they wrote can be seen but a command such as `/audit docs`.
- Agents write to each other in English. An agent that another one started doesn't see what the person wrote, so its report is in English too, unless its task names another language. Whoever starts it names the person's language when the person will read that report as it is, and otherwise passes on what it says in that language. What else holds for an agent that you start stands in [Handing work on](SKILL.md#handing-work-on).
