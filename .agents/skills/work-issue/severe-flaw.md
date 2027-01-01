# The fix of a severe security flaw

How an agent fixes a severe security flaw, and what then differs from [the skill](SKILL.md). Which flaws these are, and who makes the draft advisory, is in [Private findings](../working-rules/private-findings.md).

A branch or a pull request in the public repository shows the flaw to everyone. So the fix is made and approved in the [temporary private fork](https://docs.github.com/en/code-security/tutorials/fix-reported-vulnerabilities/collaborate-in-a-fork) of a draft security advisory, and becomes public only right before its release:

- **Fix**, once the maintainer asks for it: start the fork if the draft has none. The fix and its test go in one pull request there.
- **Check**: CI doesn't run in the fork. Fetch the public repository's whole history and tags, run the commands that CI runs, and name the results in the pull request. Then end with the report.
- **Publish**, only once the maintainer has approved the fork's pull request and said to publish it: move the branch onto the present `main`, repeat the check, and open an ordinary pull request with the same branch in the public repository.
  - From that push on, the flaw can be seen, so the merge and the release follow without a pause. The title, the body and the commit messages say what the change does, not how to use the flaw.
  - A change of the content needs a new approval, except a fix that CI needs after that push and that leaves the meaning as it is: make it at once, and say so in the report.

Until it is published, nothing about this work goes in the public repository or another public place, and the name of the branch doesn't hint at the flaw. Every `gh pr` command takes `-R <fork>` until then, or it acts on the public repository.

What else differs from the skill:

- The text of the draft takes the place of the issue.
- The skill's step 9 holds for other problems too, but their issues don't name this work or how they were found, and one whose issue would still point to the flaw or to this work, such as a bug in the same function, counts as in doubt.
- `setup-worktree.ts` makes the branch with `--private` added. `publish.ts`, which pushes to the public repository, then stops until it is run with `--make-public`: when publishing, on every run. For the fork, the agent runs `squash.ts` once more, which moves the branch onto the present `main`, then the commands of the check, pushes and opens the pull request with the commands below, and unlocks the worktree.
- If GitHub refuses to open the pull request with `-R <fork>`, the maintainer opens it on the advisory's page.
- What a review finds about the flaw itself is fixed on the branch, also when it is private.
- For a follow-up, `read-record.ts` and `setup-worktree.ts` don't know the fork: the agent reads the pull request with `gh pr view <pr> -R <fork>`, once without and once with `--comments`, and the comments on its lines with `gh api --paginate repos/<fork>/pulls/<pr>/comments`, locks the worktree that is there with `git worktree lock <path>`, and goes on in it.

In these commands, `<repository>` is the public one, written out as `<owner>/<name>`, and `<fork>` the private one:

```console
$ gh api repos/<repository>/security-advisories/<GHSA ID> --jq '.summary, .description, .private_fork.full_name'   # the draft, and its fork if it has one
$ gh api -X POST repos/<repository>/security-advisories/<GHSA ID>/forks --jq .full_name   # starts the fork, which is ready within 5 minutes
$ git push https://github.com/<fork>.git origin/main:main   # each time before the next one, or the pull request shows what merged into main since
$ git push https://github.com/<fork>.git <branch>   # in a follow-up, with --force-with-lease=<branch>:<commit pushed last>
$ gh pr create -R <fork> --base main --head <branch> --title '<title>' --body-file <file>
```
