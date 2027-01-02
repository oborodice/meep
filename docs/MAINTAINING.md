# Maintaining

This guide is for what only Meep's maintainer does: releasing, and fixing a severe security flaw. Working on the code is in [CONTRIBUTING.md](CONTRIBUTING.md).

## Releasing

The commands of this section run in a clone of this repository, not of a fork.

Releases are numbered by [semantic versioning](https://semver.org). Before 1.0, a release may ask self-hosters to do more than the usual [update steps](INSTALL.md#updating), such as resetting a device's data, and may [break `/api/v1`](../AGENTS.md#hard-rules).

Dependabot's patch and minor updates merge by themselves once CI passes, without anyone reading them. So first read what changed since the last release. Write its tag, such as `v0.2.0`, in place of `<last>`. The second command lists the updates, with links to release notes and commits, and the last one every package version that the last release didn't have:

```sh
git fetch origin --tags
git log --author=dependabot <last>..origin/main
packages() { git show "$1:package-lock.json" | grep '"resolved"' | sort -u; }
comm -13 <(packages <last>) <(packages origin/main)
```

Open the links of each update, and look through the list for what came along with them. Don't release until you can explain each of these, which can mean that someone took a package over:

- a version without a release or tag in the package's repository, when its earlier versions have one
- commits that don't fit the release notes
- a package that the last release didn't have in any version, when the update that brought it doesn't say what it is for

Raise the version in a pull request, with the new one, such as `0.3.0`, in place of `<version>`. This changes the files only; the tag comes after merging:

```sh
npm version <version> --no-git-tag-version
```

In the same pull request, change the release that [INSTALL.md](INSTALL.md#deploy) checks out to the new one. If updates have merged since you read them, read those too.

Before you merge, write the text that stands above the generated list in the release notes, as in [those of v0.2.0](https://github.com/oborodice/meep/releases/tag/v0.2.0). An agent shows it to the maintainer together with this pull request.

- It begins with a sentence or two on what the release is. Then come the parts, each for its readers: "For everyone using Meep", "For self-hosters", "For contributors" and "Updating from" the last release. Leave out a part that has nothing to say.
- It says what these readers notice, and what they have to do or know, in their words, and not what each pull request did; small things share a line. Compare with the last release: leave out what only changes the code, and what was added and taken out again, or broken and fixed, in between.
- What has to be done by hand when updating, what can't be undone afterwards, and a breaking change of `/api/v1`, always go in.
- Take it from the pull requests merged since the last release. The command below prints the list without publishing anything; write the new tag, such as `v0.3.0`, in place of `<tag>`. A title often doesn't say what its readers notice, so open the pull request unless it clearly concerns none of them.

```sh
gh api repos/oborodice/meep/releases/generate-notes -f tag_name=<tag> -f target_commitish=main --jq .body
```

The approval of this pull request covers its merge only: the tag and the release need a word of their own, also when the maintainer asked for the release at the start. The session that talks with the maintainer asks for that word before it merges, so that the merge, the tag and the release follow each other without a pause. It needn't ask when the approval itself gives it too, as the one message for [a severe flaw's fix](#fixing-a-severe-security-flaw) does.

Then merge the pull request with the [`merge-pr`](../.agents/skills/merge-pr/SKILL.md) skill, which waits until CI passed on the present `main`. That can take in more updates: read those before you tag.

Right after the merge, tag the merged `main` and publish the release: until then, INSTALL.md names a tag that doesn't exist. Neither step can be taken back: the repository's settings keep a pushed release tag from being moved or deleted, and the files of a published release from being changed. So a mistake gets the next version number. A published release's title and notes can still be edited.

Below your text, GitHub lists the pull requests merged since the previous release, sorted by [their labels](../.agents/skills/working-rules/records.md) as `.github/release.yml` says. Write the new tag in place of `<tag>`, and the file with your text in place of `<file>`:

```sh
git switch main && git pull
git tag <tag>
git push origin <tag>
gh release create <tag> --notes-file <file> --generate-notes
```

When a release turns out to be faulty, say so at the top of the notes of the release that fixes it: owners who already run the faulty one hear only of new releases.

## Fixing a severe security flaw

A branch or a pull request here shows the flaw to everyone. So the fix is made and approved in the [temporary private fork](https://docs.github.com/en/code-security/tutorials/fix-reported-vulnerabilities/collaborate-in-a-fork) of a draft security advisory, and comes here only right before its release.

Until step 4, nothing about this work goes in this repository or another public place. The name of the branch doesn't hint at the flaw. Until step 4, every `gh pr` command takes `-R <fork>`, or it acts on this repository.

Once the maintainer asks for the fix, an agent starts the fork and does steps 2 and 3 by the [`work-issue`](../.agents/skills/work-issue/SKILL.md) skill, without asking again. Then it waits.

One message from the maintainer that approves the fork's pull request and says to publish it covers steps 4 to 6: a `work-issue` agent does step 4 until CI passes, and the session that talks with the maintainer merges and does the rest.

The steps:

1. The draft is made when the flaw is found: by the maintainer, by an agent as [Private findings](../.agents/skills/working-rules/private-findings.md) says, or from a private report that the maintainer accepts. The maintainer then decides whether to keep it, close it, have it opened as an issue or have it fixed.
2. The fix, its test and the raised version ([Releasing](#releasing)) go in one pull request in the fork, and the maintainer sees the text of the release notes with it. Whoever reviews it on GitHub has to be a collaborator on the advisory.
3. CI doesn't run in the fork. Whoever writes the fix fetches this repository's whole history and tags, runs the commands of the jobs `static` and `test` in [`ci.yml`](../.github/workflows/ci.yml) (the check for leftover fixup commits works only in CI), and names the results in the pull request.
4. The pull request waits in the fork until the maintainer says when to publish it. Then the agent moves the branch onto the present `main`, reads the updates that merged since ([Releasing](#releasing)), repeats step 3, and opens an ordinary pull request here with the same branch. The session that talks with the maintainer merges it once CI passes.
   - From that push on, the flaw can be seen: that is why nothing is pushed here earlier, and why steps 4 to 6 follow each other without a pause.
   - The title, the body and the commit messages say what the change does, not how to use the flaw.
5. Right after the merge, the session tags and publishes the release, with a line at the top of its notes that it fixes a severe security flaw.
6. Once the release is out, the session rewrites the advisory's text for people who run Meep: what is affected, how bad it is and what to update to, without the steps to repeat the flaw. With that text, the affected versions and the fixed one, it publishes the advisory. This deletes the fork, whose pull request is never merged.

As with [any approval](../AGENTS.md#hard-rules), a change of the content needs a new one, except a fix that CI needs once the branch is pushed here and that leaves the meaning as it is: the agent makes it at once, and the maintainer is told.

What else differs from the skill stands in [The fix of a severe security flaw](../.agents/skills/work-issue/severe-flaw.md), which also repeats the steps that the agent needs, for other projects: change both together.

The advisory in step 6:

```sh
gh api -X PATCH repos/oborodice/meep/security-advisories/<GHSA ID> -f summary='<one line>' -F description=@<file with the new text> -f 'vulnerabilities[][package][ecosystem]=other' -f 'vulnerabilities[][vulnerable_version_range]=<such as < 0.3.0>' -f 'vulnerabilities[][patched_versions]=<version>' -f state=published --jq .state
```
