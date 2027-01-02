---
name: stack-svelte-cloudflare
description: What holds in a project with Svelte, TypeScript, Vite, Cloudflare and npm, beyond what holds in any project - criteria on code and tests, and pages that go with an audit. For agents and other skills to read while they write, review or audit a change in such a project, not for a person to start. It is no guide to Svelte or Cloudflare.
user-invocable: false
---

# Svelte on Cloudflare

Only agents and other skills read this page. A person starts the skill for the work that they want done instead, such as the one that writes, reviews or audits a change.

This skill takes as given that the project uses **Svelte, TypeScript, Vite, Cloudflare and npm**. Without one of these, it isn't made for the project.

What is about **Vitest, Playwright or Oxlint** names that tool, and is left out where the project uses another one. A script that needs one then only says that the project doesn't use it. What the script would have found out, look into yourself.

It adds to skills that work in any project. They look for a folder `parts/` in the skills beside them, and read what is there together with their own pages, so nobody has to name this one. Installed alone, it is only a box of tools: its criteria can be read, but nothing joins them with others or asks them of a change, and some say only what a tool adds to a rule that stands elsewhere under the same number.

- `parts/`: what it adds, in files of the same names as those that they go with.
  - `parts/criteria/<viewpoint>.md`: items of the criteria. After its number, each names in round brackets the tools that it is about.
- `scripts/`: the small parts that scripts are made of, such as running a command and reading the settings. It needs nothing of another skill, so what both need is held in both.

## What a project sets

`.agents/project/settings.json` in the root of the project holds short values as one JSON object. What only this skill reads stands there in an object of its own, under `stack-svelte-cloudflare`, and every value may be missing. One of the wrong form, or with a name that isn't listed here, stops the script with a message, and so does one of these at the top of the file. The scripts named here stand with the skills for any project so far, not in this one.

- `features`, such as `["app/features"]`: folders in which each folder counts as a part of its own. Elsewhere, `dependencies.ts` tells parts apart down to the second level.
- `lintWithin`, such as `["server"]`: top folders that have rules on what may import what inside them, so that `lint-gaps.ts` tries out each file and folder there. Without it, it tries out each top folder as a whole.
- `guardSwitches`, such as `["allowWarnings"]`: functions with which a test switches off a guard of the shared setup. `test-spots.ts` lists their calls.
- `ciWorkflow`, such as `"test.yml"`: the file name of the workflow that runs the tests. Without it, `ci-history.ts` reads the runs of all workflows.
- `buildOutput`, such as `"build"`: the folder that the build writes. Without it, `build-contents.ts` takes `dist`.
- `codeFolders`, such as `["src"]`: the folders of the app's own code, as against its tools. Without it, `old-browsers.ts` looks in every folder for who uses a feature.
- `oldestBrowsers`, such as `"BROWSERS.md"`: the document that promises the oldest browsers, in lines such as "- Safari 18 or later". Without it, `old-browsers.ts` stops.

Three more stand at the top of the file, since other skills read them too: `runtimes`, such as `["src", "server"]`, `shared`, such as `"shared"`, and `servedFiles`, such as `"build/client"`. No script of this skill notices a wrong name there.
