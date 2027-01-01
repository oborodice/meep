# The fix of a severe security flaw

What differs from [the skill](SKILL.md) for the agent that fixes a severe security flaw. First read [Fixing a severe security flaw](../../../docs/MAINTAINING.md#fixing-a-severe-security-flaw): it says what stays out of public places until when, and the steps with a number are its steps, not the skill's.

- The text of the draft takes the place of the issue.
- The skill's step 9 holds for other problems too, but their issues don't name this work or how they were found, and one whose issue would still point to the flaw or to this work, such as a bug in the same function, counts as in doubt.
- `setup-worktree.ts` makes the branch with `--private` added. `publish.ts`, which pushes here, then stops until it is run with `--make-public`: in step 4, on every run. For the fork, the agent runs `squash.ts` once more, which moves the branch onto the present `main`, then the commands of step 3, pushes and opens the pull request with the commands below, and unlocks the worktree.
- If GitHub refuses to open the pull request with `-R <fork>`, the maintainer opens it on the advisory's page.
- What a review finds about the flaw itself is fixed on the branch, also when it is private.
- For a follow-up, `read-record.ts` and `setup-worktree.ts` don't know the fork: the agent reads the pull request with `gh pr view <pr> -R <fork>`, once without and once with `--comments`, and the comments on its lines with `gh api --paginate repos/<fork>/pulls/<pr>/comments`, locks the worktree that is there with `git worktree lock <path>`, and goes on in it.

```console
$ gh api repos/oborodice/meep/security-advisories/<GHSA ID> --jq '.summary, .description, .private_fork.full_name'   # the draft, and its fork if it has one
$ gh api -X POST repos/oborodice/meep/security-advisories/<GHSA ID>/forks --jq .full_name   # starts the fork, which is ready within 5 minutes
$ git push https://github.com/<fork>.git origin/main:main   # each time before the next one, or the pull request shows what merged here since
$ git push https://github.com/<fork>.git <branch>   # in a follow-up, with --force-with-lease=<branch>:<commit pushed last>
$ gh pr create -R <fork> --base main --head <branch> --title '<title>' --body-file <file>
```
