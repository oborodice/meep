# Dependencies

These rules are for adding and updating packages. What a new package has to meet in any project, such as its license and that it is maintained, isn't repeated here: agents read it in the criteria ([Packages](../.agents/skills/criteria/architecture.md#packages-adding-raising-and-removing-them)).

Before you add one, run `node scripts/package-facts.ts <name>`. It prints what can be looked up, and the version to add: the newest that has been out as long as `cooldown` in `.github/dependabot.yml` asks. Only a security fix may be newer.

## Where a package goes and its license notice

`package.json` shows what reaches production: libraries shipped in the app, the service worker or the Worker go in `dependencies`, build and dev tools in `devDependencies`. The build puts the license texts of `dependencies`, and of what they depend on, in `/licenses.txt`; a shipped library listed as a dev dependency would go out without its notice. A build tool that adds code of its own to the files that browsers download stays in `devDependencies`, and is listed in `BUILD_TOOLS` in `vite/licenses.ts`.

A shipped package can also hold compiled code of others, such as a runtime in its WebAssembly. When that code's license asks for a notice that the package lacks, put the text in `vite/license-texts/` and list the file in `COMPILED_IN` in `vite/licenses.ts`.

## Install scripts

Only the install script of `lefthook` runs: `allowScripts` in `package.json` approves it, and denies the other packages that have one. The approval names no version, because one that did would stop the install at every update, and Lefthook's binary runs at each commit anyway.

When a package with an install script isn't listed there, whether you add it or another package brings it in, the install stops with `ESTRICTALLOWSCRIPTS` before any script runs (`strict-allow-scripts` in [`.npmrc`](../.npmrc)). Add `"<name>": false` to `allowScripts` and install again. Then read the script in `node_modules/`, and change the entry to `true` only when the project needs what the script does.

## Updating

- Leave `npm audit fix --force` and `overrides` alone: the remaining advisories are in build-only tools and wait for their parents to update (`npm audit fix --force` would downgrade `vite-plugin-pwa`).
- Keep `workbox-*` at the version of the `workbox-build` that `vite-plugin-pwa` uses, and raise them together.
- Raise the versions in `mise.toml` by hand, and with them the version of mise itself, which each `jdx/mise-action` step in `.github/workflows/` names; Dependabot covers neither.
