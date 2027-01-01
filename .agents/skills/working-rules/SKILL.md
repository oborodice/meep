---
name: working-rules
description: The rules that an agent's work follows whichever skill it uses, such as how to divide changes into commits and pull requests, and what goes in commit messages, pull requests, issues, comments and reports, in which language, and which security findings stay out of all that is public. For agents and the other skills to read, not for a person to start. Use before fixing a mistake, before writing any of these, or before starting another agent, unless another skill has already led you to the page you need.
user-invocable: false
---

# Working rules

What holds in one project only stands in `.agents/project/working-rules.md` in the root of that project: read it too if it exists.

Only agents and the other skills read this page: a person starts one of those skills instead, such as [work-issue](../work-issue/SKILL.md) or [review-pr](../review-pr/SKILL.md).

The pages that several skills share. The skills link to them and to the sections below, and an agent that works without a skill starts here:

- [Commits, pull requests and issues](records.md): where else to look for a mistake, how to divide the work, what to write in each, by which template, and in which language.
- [Private findings](private-findings.md): which security flaws, suspected ones too, stay out of everything public, and where they go instead.
- [Where rules go](where-rules-go.md): where a rule stands so that whoever writes, reviews and audits reads it, how an item of the criteria is written, and where the files of the skills go.

## Running the skills' scripts

The skills, and what their scripts print, name a script as in `node <skills>/work-issue/scripts/publish.ts`. `<skills>` is the folder that holds the folders of the skills: of this one, `working-rules/`, and of the others. You know it from the path under which you opened the skill, or which your tool gave as the skill's folder.

- **Stay in the root of the project**, or of the worktree, that the work is about, and don't change into the skill's folder: a script works on the project it is started in.
- **When `<skills>` lies inside the project, write it from that root**, such as `.claude/skills` or `.agents/skills`. In a worktree, the same command then runs the worktree's own copy, which fits what is checked out there.
- **Otherwise write it in full**, such as `/home/me/.agents/skills`, also for a worktree that holds no copy of the skills. Some scripts of the audits, such as those of `audit-operations`, also need the code of the repository that the skills come from, and stop without it.
- A command without `<skills>` runs a script of the project itself.
- **What a script needs of the project** it reads there. Without it, the script does the rest, and its output says what it left out. One that can do nothing then stops and says what it lacks: go on without it.
  - `package.json`: which of `npm run check`, `npm run lint` and `npm run format:check` the project has.
  - `.agents/project/settings.json`: [what the project sets](#what-a-project-sets).
  - The packages `vite` (from version 8) and `svelte`: they read the JavaScript, TypeScript and Svelte that a script measures or searches. Without `svelte`, its components are left out.
  - The package `playwright`: the scripts of the audits use the running app with it.
  - The packages `svelte` and `typescript`: `old-browsers.ts` reads with them what was built, the CSS and the JavaScript.
  - `package.json` and `tsconfig.json`: the other names under which its files are imported, such as `@/…`.

## What holds in one project only

When you follow a skill, also read `.agents/project/<its name>.md` in the root of the project, such as `.agents/project/work-issue.md`, if that file exists: it says what holds there beyond the skill's own pages. What only one of these pages needs is in `.agents/project/<its name>/<page>.md`, and that page says to read it. Without it, the skill works as its pages say. The project's own [criteria](../criteria/SKILL.md) are in `.agents/project/criteria/`. `what-to-read.ts` prints them with the others.

## What a project sets

`.agents/project/settings.json` in the root of the project holds the short values that the skills need to know of it, as one JSON object. Every value may be missing, and so may the file: the script that reads a value then does what stands here. One of the wrong form, or with a name that isn't listed here, stops the script with a message. What needs words stands in the [pages](#what-holds-in-one-project-only) instead.

- `requiredChecks`, such as `["build", "test"]`: the names of the checks that have to pass before a merge into `main`. An empty list means that none is awaited, for a pull request into any branch, and `watch.ts` tells of none. Without it, the scripts wait for all checks that they see, and when the project has no workflow in `.github/workflows/` either, they go on once none has appeared. A check that appears late, such as of a job that waits for another, can then be missed: name the checks there.
- `runtimes`, such as `["src", "server"]`: the top folders whose code each runs in a place of its own, such as the page and the server. Without it, every folder counts.
- `shared`, such as `"shared"`: the top folder with the code that several runtimes use. Without it, `dependencies.ts` leaves out who uses what it exports.
- `features`, such as `["app/features"]`: folders in which each folder counts as a part of its own. Elsewhere, `dependencies.ts` tells parts apart down to the second level.
- `lintWithin`, such as `["server"]`: top folders that have rules on what may import what inside them, so that `lint-gaps.ts` tries out each file and folder there. Without it, it tries out each top folder as a whole.
- `apiDescription`, such as `"api.yaml"`: the description of the public API. One in YAML needs the package `yaml` in the project. Without it, `since-releases.ts` leaves the API out, as it does with each of the next three.
- `migrations`, such as `"migrations/*.sql"`: the files of the migrations, as a pattern for git.
- `keptNames`, such as `"myapp"`: how the names begin that the app's devices keep, such as those of its cookies and databases.
- `databaseVersion`, such as `"DB_VERSION"`: the constant with the version of the database on a device.
- `guardSwitches`, such as `["allowWarnings"]`: functions with which a test switches off a guard of the shared setup. `test-spots.ts` lists their calls.
- `ciWorkflow`, such as `"test.yml"`: the file name of the workflow that runs the tests. Without it, `ci-history.ts` reads the runs of all workflows.
- `buildOutput`, such as `"build"`: the folder that `npm run build` writes. Without it, `build-contents.ts` takes `dist`.
- `servedFiles`, such as `"build/client"`: the folder in it whose files are served as they are. Without it, `response-headers.ts` asks for none of them, and `old-browsers.ts` and `parts.ts` stop.
- `codeFolders`, such as `["src"]`: the folders of the app's own code, as against its tools. Without it, `old-browsers.ts` looks in every folder for who uses a feature.
- `oldestBrowsers`, such as `"BROWSERS.md"`: the document that promises the oldest browsers, in lines such as "- Safari 18 or later". Without it, `old-browsers.ts` stops.

## Handing work on

Some steps need a reader of their own: eyes that didn't write the change or find the problem, or each part read by itself. Other work is handed on whole, such as a change from the session that talks with the maintainer. The skill says which work that is and what goes in the brief, and comes first where it says otherwise; whoever follows the skill does the rest. Who takes a brief stands only here. Where a skill names a reviewer, a specialist or a checking agent, it means that one, whoever it is.

- **Start a new agent with each brief**, all at the same time, also in a later round. Pass the brief on word for word, and add only what the skill allows: above all not what you think or what others found.
- **Where you can't start any, follow each brief yourself**, one after the other. Write down what you found in each part before you begin the next. You know too much, so say who did it where the result goes: for a change that you wrote, "Checked" in the body of the pull request says that its author checked it; an audit's record and issues say that whoever found the problems checked them. A trial whose reader must not know what is tested, such as a [smoke test](../smoke-test/SKILL.md), can't go this way: leave it undone, and say so.
- Wait for every report, and change nothing meanwhile in what is read, such as the worktree. A part whose agent fails, or ends without a full report, isn't done: hand it on once more, then treat it as where you can't start any.
- What a step sends back to an agent that can't be reached anymore goes to a new one, with the same brief and the report.
