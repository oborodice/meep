# Security: with the tools in round brackets

What holds of the audit in a project that uses one of these tools, beyond [the skill's page](SKILL.md). The items are in [stack/security.md](../criteria/stack/security.md).

## Under each heading

- **What an install brings in** (M7, npm): see that `min-release-age`, `allow-git` and `allow-remote` stand in the project's own npm configuration, not only in yours, and that `npm config get <name>` in the worktree's root prints the same. Use the npm that the project uses: an older one prints a setting that it doesn't know, and ignores it.
  - npm 11.21.3 kept to all three when tried. Only when the project uses an older version or another major one, try it, in a throwaway folder that holds only the project's npm configuration and a `package.json` of its own. Install, with `--registry <its address>`, a made-up package that depends on a second one, from a small registry of your own on this machine. Its `time` gives each a version a month old and one of today: both come in at the old one. A package from git and one from a URL are refused. `npm ci`, and an install with a lock file that holds a version already, take it however new it is, so they don't show whether `min-release-age` works.

## The references

- **Installing packages** (M7, npm): OWASP's [npm security cheat sheet](https://cheatsheetseries.owasp.org/cheatsheets/NPM_Security_Cheat_Sheet.html), chosen because ASVS asks that packages are known and without known flaws, not what guards an install. It has no versions: read it anew in each run.

## Left out of the npm security cheat sheet

The sheet is taken up by M7 (install scripts, made-up names), A77 of `architecture` with M7 (waiting for new versions), 15.1.2 (the lock file), 15.1.1 and 15.2.1 (known flaws, updates), M14 (reporting a flaw) and A70 of `architecture` (whether a package is maintained). Left out:

- **Publishing to npm** (secrets in a package, two factors, tokens, trusted publishing): for a project that is itself a package.
- **A registry of one's own, with lists of components and signatures**: for a company with many projects. The lock file lists each package with its hash (15.1.2).
- **Internal names**: for a project with private packages, whose names a stranger could register.
- **Examples in a README**: code taken from one is the project's own code, and every item asks the same of it.
- **Projects that one didn't write**: that is about trying out someone else's project, not about this one. `review-pr` says what not to run of a pull request from outside.
