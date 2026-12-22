# Dependencies

`package.json` shows what reaches production: libraries shipped in the app, the service worker or the Worker go in `dependencies`, build and dev tools in `devDependencies`.

## Adding a package

Add a package, to either list, only when it meets all of these, and give the reasons in the pull request:

- It is maintained and likely to stay so: a release or answered issues within the last year, and not deprecated.
- Its license fits this MIT project (MIT, ISC, BSD, Apache-2.0); check its dependencies' too.
- Its interface is small, and it brings little the code won't use.
- It is modern: when code imports it, ES modules and its own TypeScript types; in what ships, no polyfills for old browsers.
- The code is simpler or shorter with it than without it.

`scripts/package-facts.ts` looks up what it can: the latest version and its release date, deprecation, license, module format, types, install scripts, the direct dependencies with their licenses, and the repository's last push and issue activity. Whether its interface is small and whether it makes the code simpler are yours to judge by reading.

```console
$ node scripts/package-facts.ts <name>
```

Add the newest version that has been out as long as the Dependabot cooldown (`cooldown.default-days` in [`.github/dependabot.yml`](../.github/dependabot.yml)), so a new package waits as long as an update would; only a security fix may be newer. `package-facts.ts` prints it as `to install`. Pin it exactly: npm saves the exact version (`save-exact` in [`.npmrc`](../.npmrc)), and a GitHub Action is pinned to the commit SHA of that release.

A new package with an install script prints a warning. Decide at once with `npm install-scripts approve` or `deny`, and commit the `package.json` change. The approval for `lefthook` is pinned to its version: after Dependabot raises it, review the script and approve again.

## Updating

- Leave `npm audit fix --force` and `overrides` alone: the remaining advisories are in build-only tools and wait for their parents to update (`npm audit fix --force` would downgrade `vite-plugin-pwa`).
- Keep `workbox-*` at the version of the `workbox-build` that `vite-plugin-pwa` uses, and raise them together.
- Raise the versions in `mise.toml` by hand; Dependabot doesn't cover them.
