# Dependencies

`package.json` shows what reaches production: libraries shipped in the app, the service worker or the Worker go in `dependencies`, build and dev tools in `devDependencies`. The build puts the license texts of `dependencies`, and of what they depend on, in `/licenses.txt`; a shipped library listed as a dev dependency would go out without its notice. A build tool that adds code of its own to the files that browsers download stays in `devDependencies`, and is listed in `BUILD_TOOLS` in `vite/licenses.ts`. A shipped package can also hold compiled code of others, such as a runtime in its WebAssembly. When that code's license asks for a notice that the package lacks, put the text in `vite/license-texts/` and list the file in `COMPILED_IN` in `vite/licenses.ts`.

## Adding a package

Add a package, to either list, only when it meets all of these, and give the reasons in the pull request:

- It is maintained and likely to stay so: a release or answered issues within the last year, and not deprecated.
- Its license fits this MIT project (MIT, ISC, BSD, Apache-2.0); check its dependencies' too.
- Its interface is small, and it brings little the code won't use.
- It is modern: when code imports it, ES modules and its own TypeScript types; in what ships, no polyfills for old browsers.
- It fits the project's stack: it supports what it plugs into at the versions in `package.json` and `mise.toml`, runs in the runtime that will use it (such as the Service Worker or the Workers runtime), and works with the tools the project has instead of doing the job of one.
- The code is simpler or shorter with it than without it.

`scripts/package-facts.ts` looks up what it can. The rest is yours to judge by reading: whether its interface is small, where it runs, whether it does the job of a tool the project has, and whether it makes the code simpler.

```console
$ node scripts/package-facts.ts <name>
```

Add the newest version that has been out as long as the Dependabot cooldown (`cooldown.default-days` in [`.github/dependabot.yml`](../.github/dependabot.yml)), so a new package waits as long as an update would; only a security fix may be newer. `package-facts.ts` prints that version. Pin it exactly: npm saves the exact version (`save-exact` in [`.npmrc`](../.npmrc)), and a GitHub Action is pinned to the commit SHA of that release.

## Install scripts

Only the install script of `lefthook` runs: `allowScripts` in `package.json` approves it, and denies the other packages that have one. The approval names no version, because one that did would stop the install at every update, and Lefthook's binary runs at each commit anyway.

When a package with an install script isn't listed there, whether you add it or another package brings it in, the install stops with `ESTRICTALLOWSCRIPTS` before any script runs (`strict-allow-scripts` in [`.npmrc`](../.npmrc)). Add `"<name>": false` to `allowScripts` and install again. Then read the script in `node_modules/`, and change the entry to `true` only when the project needs what the script does.

## Updating

- Leave `npm audit fix --force` and `overrides` alone: the remaining advisories are in build-only tools and wait for their parents to update (`npm audit fix --force` would downgrade `vite-plugin-pwa`).
- Keep `workbox-*` at the version of the `workbox-build` that `vite-plugin-pwa` uses, and raise them together.
- Raise the versions in `mise.toml` by hand, and with them the version of mise itself, which each `jdx/mise-action` step in `.github/workflows/` names; Dependabot covers neither.
